# AI Coding Agent Instructions - Micro Insurance App

## Architecture Overview

**Stack**: Node.js + Express + TypeScript + Prisma ORM + PostgreSQL + Redis

**Core Layers**:

- **Controllers** (`src/controllers/`): Express route handlers, thin adapters that call services and format responses
- **Services** (`src/services/`): Business logic; call Prisma, external APIs, notification service
- **Middleware** (`src/middleware/`): Auth (JWT validation), validation (Zod schemas), error handling, rate limiting
- **Routes** (`src/routes/`): Express route definitions with middleware chains
- **Validators** (`src/validators/`): Zod schema definitions for input validation
- **Utils** (`src/utils/security.ts`): Cryptography, JWT, password hashing (bcrypt with SHA-256 prehashing)
- **Config** (`src/config/`): Database, Redis, logger, JWT secrets, external service credentials

**Data Flow**: HTTP Request → Route → Middleware (auth/validation) → Controller → Service → Prisma/External APIs → Response

## Key Architectural Patterns

### Error Handling

All errors must throw `AppError` from `src/middleware/errorHandler.ts`:

```typescript
throw new AppError('User not found', 404, 'USER_NOT_FOUND', { userId });
```

Parameters: `(message, statusCode=500, code='INTERNAL_ERROR', details?)`

The global error handler in `src/app.ts` catches all errors and returns structured JSON responses with error codes for client handling.

### Request Validation

Use **Zod schemas** defined in `src/validators/` and apply `validate(schema)` middleware:

```typescript
router.post('/register', validate(registerSchema), authController.register);
```

Validation errors automatically return 400 with field-level error details.

### Authentication

JWT-based with refresh tokens. Middleware `authenticate` in `src/middleware/auth.ts`:

- Validates Bearer token against `config.jwt.secret`
- Verifies session exists in DB and hasn't expired
- Sets `req.user` (id, email) for downstream handlers
- Never allow requests without this middleware unless explicitly public

### Password Security

Three-step hashing for registration/password-reset/password-change:

1. **Prehash** with SHA-256: `prehashPassword(password)` in `src/utils/security.ts`
2. **Hash** with bcrypt (12 rounds): `hashPassword(prehashed)`
3. **Compare** during login: `comparePassword(prehashed, hash)`

This prevents rainbow tables if bcrypt params are leaked.

### Audit Logging

All sensitive actions (login, password change, 2FA setup) must call:

```typescript
await authService.auditLog(userId, 'ACTION_NAME', metadata, entity?, entityId?, ipAddress?, userAgent?);
```

Creates `AuditLog` records in Prisma for compliance and debugging.

### 2FA Implementation

Uses **TOTP** (Time-based One-Time Password) and SMS:

- `setup2FA(userId)`: Returns secret + otpauth URL for QR code
- `enable2FA(userId, token)`: Verifies code with `authenticator.check(token, secret)`
- `verify2FA(userId, token)`: Returns boolean (used during login)
- `send2FACodeSMS(userId)`: Generates 6-digit code, sends via Twilio, stores in `User.twoFactorSecret`

## CRITICAL: Security & Authorization Requirements

### 1. Request Validation (MANDATORY)

**ALL route endpoints MUST have validation middleware:**

```typescript
// ✅ CORRECT: Every route has validation
router.post('/endpoint', validate(schema), controller.handler);
router.put('/endpoint/:id', authenticate, validate(schema), controller.handler);

// ❌ WRONG: Missing validation
router.post('/endpoint', controller.handler);
```

**Rules:**
- Every POST, PUT, PATCH endpoint MUST use `validate(schema)` middleware
- GET endpoints with query parameters MUST validate query params
- Path parameters MUST be validated in the service layer
- Never trust `req.body`, `req.query`, or `req.params` without validation

### 2. Authentication (MANDATORY for Protected Routes)

**ALL routes that access user data MUST use authentication:**

```typescript
// ✅ CORRECT: Protected route with authentication
router.get('/profile', authenticate, controller.getProfile);
router.put('/profile', authenticate, validate(schema), controller.updateProfile);

// ❌ WRONG: Missing authentication
router.get('/profile', controller.getProfile);
```

**Rules:**
- Use `authenticate` middleware from `src/middleware/auth.ts`
- Only public endpoints (register, login, password reset) can skip authentication
- `authenticate` sets `req.user` with `{ id, email, role }`
- Always check `req.user` exists before accessing user data

### 3. Authorization & Data Access Control

**CRITICAL: Users can ONLY access their own data. Admins have LIMITED access.**

#### User Data Access Rules:

```typescript
// ✅ CORRECT: User can only access their own data
export const getProfile = asyncHandler(async (req: AuthRequest, res: Response) => {
  // Always use req.user!.id, never allow userId from params/body
  const user = await service.getProfile(req.user!.id);
  res.json({ success: true, data: user });
});

// ✅ CORRECT: Admin can view user data but with restrictions
export const getUserProfile = asyncHandler(async (req: AuthRequest, res: Response) => {
  const targetUserId = req.params.userId;

  // Admin can view, but check if it's their own data first
  if (req.user!.role !== UserRole.ADMIN && req.user!.id !== targetUserId) {
    throw new AuthorizationError('You can only access your own data');
  }

  const user = await service.getProfile(targetUserId);
  // Filter sensitive fields that admin shouldn't see
  const filtered = filterSensitiveData(user, req.user!.role);
  res.json({ success: true, data: filtered });
});

// ❌ WRONG: Allows user to access any user's data
export const getProfile = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.params.userId; // DANGEROUS!
  const user = await service.getProfile(userId);
  res.json({ success: true, data: user });
});
```

#### Admin Limitations:

**Admin CAN:**
- View user profiles (with filtered sensitive data)
- Manage user status (ACTIVE, SUSPENDED, etc.)
- View user policies, claims, payments
- Manage system-wide settings
- View audit logs

**Admin CANNOT modify (only user can):**
- User password (must use password reset flow)
- User email address
- User phone number
- 2FA settings (user must manage their own 2FA)
- Security settings (password history, etc.)
- Personal sensitive data (dateOfBirth, SSN, etc.)

**Implementation Pattern:**

```typescript
// Service method with authorization check
async updateUserStatus(adminUserId: string, targetUserId: string, status: UserStatus) {
  // Verify admin
  const admin = await prisma.user.findUnique({ where: { id: adminUserId } });
  if (admin?.role !== UserRole.ADMIN) {
    throw new AuthorizationError('Admin access required');
  }

  // Admin can update status
  const user = await prisma.user.update({
    where: { id: targetUserId },
    data: { status },
  });

  // Log admin action
  await this.auditLog(adminUserId, 'ADMIN_UPDATE_USER_STATUS',
    { targetUserId, status }, 'User', targetUserId);

  return user;
}

// Service method - user can only update their own password
async changePassword(userId: string, currentPassword: string, newPassword: string) {
  // No admin override - user must know current password
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const isValid = await verifyPassword(currentPassword, user.passwordHash);
  if (!isValid) {
    throw new AuthenticationError('Current password is incorrect');
  }

  // Update password
  const passwordHash = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash },
  });

  // Log user action
  await this.auditLog(userId, 'CHANGE_PASSWORD', {}, 'User', userId);
}
```

#### Role-Based Authorization Middleware:

```typescript
import { adminOnly, adminOrAgent, staffOnly, authorize } from '../middleware/auth';

// Admin only
router.delete('/users/:id', authenticate, adminOnly, controller.deleteUser);

// Admin or Agent
router.get('/claims', authenticate, adminOrAgent, controller.listClaims);

// Admin, Agent, or Underwriter
router.put('/policies/:id/approve', authenticate, staffOnly, controller.approvePolicy);

// Custom roles
router.get('/reports', authenticate, authorize(UserRole.ADMIN, UserRole.UNDERWRITER), controller.getReports);
```

### 4. Idempotent Endpoints (MANDATORY)

**State management endpoints MUST be idempotent** - calling them multiple times should return the same result.

**Endpoints that MUST be idempotent:**

1. **Verification endpoints:**
   - `POST /auth/verify-email` - Return success if already verified
   - `POST /auth/verify-phone` - Return success if already verified

2. **State toggle endpoints:**
   - `POST /auth/2fa/enable` - Return success if already enabled
   - `POST /auth/2fa/disable` - Return success if already disabled

3. **Resend endpoints:**
   - `POST /auth/resend-email-verification` - Return success if already verified
   - `POST /auth/resend-phone-verification` - Return success if already verified

4. **Logout endpoints:**
   - `POST /auth/logout` - Safe to call multiple times
   - `POST /auth/logout-all` - Safe to call multiple times

**Implementation Pattern:**

```typescript
// ✅ CORRECT: Idempotent - returns success if already in desired state
async verifyEmail(email: string, token: string) {
  const user = await prisma.user.findUnique({ where: { email } });

  if (user.emailVerified) {
    return {
      message: 'Email already verified',
      alreadyVerified: true
    };
  }

  // Verify token and update...
}

// ❌ WRONG: Throws error if already verified
async verifyEmail(email: string, token: string) {
  const user = await prisma.user.findUnique({ where: { email } });

  if (user.emailVerified) {
    throw new AppError('Email already verified', 400, 'EMAIL_ALREADY_VERIFIED');
  }
}
```

**For security-sensitive operations (like disable2FA):**
Still verify credentials even if already in desired state to prevent information leakage:

```typescript
if (!user.twoFactorEnabled) {
  // Still verify password for security
  const isValidPassword = await verifyPassword(password, user.passwordHash);
  if (!isValidPassword) {
    throw new AuthenticationError('Password is incorrect');
  }
  return {
    message: '2FA already disabled',
    alreadyDisabled: true
  };
}
```

### 5. Audit Logging (MANDATORY)

**EVERY action/activity MUST be logged with user, action, timestamp, and metadata.**

**Rules:**
- Log ALL create, update, delete operations
- Log ALL authentication events (login, logout, password change)
- Log ALL authorization-sensitive actions (admin actions, role changes)
- Log ALL financial transactions (payments, refunds, policy changes)
- Include IP address and user agent when available
- Include metadata about what changed (before/after values)

**Implementation Pattern:**

```typescript
// Service method with audit logging
async updateProfile(userId: string, data: Partial<ProfileData>) {
  const oldData = await prisma.user.findUnique({ where: { id: userId } });

  const user = await prisma.user.update({
    where: { id: userId },
    data,
  });

  // ✅ CORRECT: Log with user, action, metadata, timestamp
  await this.auditLog(
    userId,                           // Who did it
    'UPDATE_PROFILE',                 // What action
    {
      changes: {
        before: oldData,
        after: user
      }
    },                                // Metadata
    'User',                           // Entity type
    userId,                           // Entity ID
    req.ip,                           // IP address
    req.get('user-agent')             // User agent
  );

  return user;
}

// Admin action logging
async adminUpdateUserStatus(adminUserId: string, targetUserId: string, status: UserStatus) {
  const user = await prisma.user.update({
    where: { id: targetUserId },
    data: { status },
  });

  // ✅ CORRECT: Log admin action with target user info
  await this.auditLog(
    adminUserId,                      // Admin who did it
    'ADMIN_UPDATE_USER_STATUS',       // Action
    {
      targetUserId,
      targetEmail: user.email,
      newStatus: status
    },                                // Metadata
    'User',                           // Entity type
    targetUserId,                     // Target entity ID
    req.ip,
    req.get('user-agent')
  );

  return user;
}
```

**AuditLog Structure:**
- `userId`: Who performed the action
- `action`: Action name (e.g., 'UPDATE_PROFILE', 'ADMIN_DELETE_USER')
- `changes`: JSON metadata about what changed
- `entity`: Entity type ('User', 'Policy', 'Claim', etc.)
- `entityId`: ID of the affected entity
- `ipAddress`: IP address of the requester
- `userAgent`: User agent string
- `createdAt`: Automatic timestamp

**Common Audit Actions:**
- `LOGIN`, `LOGOUT`, `LOGOUT_ALL`
- `REGISTER`, `EMAIL_VERIFIED`, `PHONE_VERIFIED`
- `CHANGE_PASSWORD`, `RESET_PASSWORD`, `REQUEST_PASSWORD_RESET`
- `UPDATE_PROFILE`, `DELETE_ACCOUNT`
- `2FA_SETUP`, `2FA_ENABLED`, `2FA_DISABLED`
- `ADMIN_UPDATE_USER_STATUS`, `ADMIN_DELETE_USER`
- `CREATE_POLICY`, `UPDATE_POLICY`, `CANCEL_POLICY`
- `SUBMIT_CLAIM`, `UPDATE_CLAIM_STATUS`
- `CREATE_PAYMENT`, `PROCESS_REFUND`

### 6. Route Implementation Checklist

**Before implementing ANY new route, ensure:**

- [ ] **Validation**: Zod schema created and `validate(schema)` middleware applied
- [ ] **Authentication**: `authenticate` middleware applied (unless public endpoint)
- [ ] **Authorization**: User can only access their own data OR proper role check
- [ ] **Admin Limitations**: Admin cannot modify user-only fields (password, email, 2FA, etc.)
- [ ] **Idempotency**: State management endpoints return success if already in desired state
- [ ] **Audit Logging**: Every action logged with user, action, metadata, timestamp
- [ ] **Error Handling**: Uses `asyncHandler` and throws appropriate `AppError` types
- [ ] **Response Format**: Returns `{ success: true, data: ... }` structure

**Example Complete Route:**

```typescript
// Route definition
router.put(
  '/profile',
  authenticate,                    // ✅ Authentication
  validate(updateProfileSchema),   // ✅ Validation
  controller.updateProfile
);

// Controller
export const updateProfile = asyncHandler(async (req: AuthRequest, res: Response) => {
  // ✅ Uses req.user!.id (user can only update their own profile)
  const user = await service.updateProfile(req.user!.id, req.body);
  res.json({ success: true, data: { user } });
});

// Service
async updateProfile(userId: string, data: Partial<ProfileData>) {
  // ✅ User can only update their own profile (no userId param needed)
  const user = await prisma.user.update({
    where: { id: userId },
    data,
  });

  // ✅ Audit logging
  await this.auditLog(
    userId,
    'UPDATE_PROFILE',
    { changes: data },
    'User',
    userId
  );

  return user;
}
```

## Critical Developer Workflows

### Local Development

```bash
npm run dev              # Start nodemon watcher (watches src/, restarts on change)
npm run prisma:migrate  # Create + apply new migration
npm run prisma:seed     # Run seed.ts to populate test data
npm run prisma:studio   # Open Prisma GUI to browse/edit DB
```

### Testing

```bash
npm test                # Run all tests with coverage
npm run test:unit       # Run unit tests only
npm run test:integration # Run integration tests
npm run test:e2e        # Run end-to-end tests
npm run test:watch      # Watch mode for TDD
```

Tests live in `tests/` with structure mirroring `src/`: `tests/unit/auth.service.test.ts`, `tests/e2e/auth.e2e.test.ts`, etc.

### Database Migrations

After modifying `prisma/schema.prisma`:

```bash
npx prisma migrate dev --name add_new_field
```

This creates migration in `prisma/migrations/`, applies it, and regenerates Prisma client.

**Database Reset Commands (Development Only):**

```bash
# Reset database, run all migrations, and seed data
npx prisma migrate reset

# Reset database without seeding
npx prisma migrate reset --skip-seed

# Force reset (skip confirmation)
npx prisma migrate reset --force

# Generate Prisma client after schema changes
npx prisma generate
```

⚠️ **WARNING:** `prisma migrate reset` will **DELETE ALL DATA** in the database. Only use in development!

### API Documentation

Swagger docs are auto-generated and served at `/api-docs`. Add JSDoc comments to controllers:

```typescript
/**
 * @swagger
 * /auth/login:
 *   post:
 *     summary: Login user
 *     tags: [Authentication]
 */
```

**CRITICAL: Swagger Schema Alignment**

When adding or updating Swagger documentation, **ALWAYS** ensure the request/response schemas in `src/config/swagger.ts` match the validation requirements defined in the corresponding Zod validators (`src/validators/*.ts`):

1. **Required fields**: Must match `required` array in Swagger schema
2. **Field constraints**:
   - `minLength`/`maxLength` must match `z.string().min()/.max()`
   - `pattern` must match `z.string().regex()`
   - `format` (email, date) must match Zod format validations
3. **Optional fields**: Must be marked optional in both Swagger and Zod
4. **Descriptions**: Should explain validation rules to API consumers

**Example alignment:**
- Zod: `z.string().min(8).regex(/[A-Z]/)`
- Swagger: `{ type: 'string', minLength: 8, pattern: '...', description: 'Must be 8+ chars with uppercase' }`

Always verify alignment before committing. See `src/config/swagger.ts` for examples.

### Idempotent Endpoints

**CRITICAL: When developing endpoints that manage state, they MUST be idempotent.**

Idempotent endpoints return the same result regardless of how many times they're called. This is essential for:
- Better UX (no errors for repeated actions)
- Network reliability (safe to retry)
- REST API best practices

**Endpoints that MUST be idempotent:**

1. **Verification endpoints:**
   - `POST /auth/verify-email` - Return success if already verified
   - `POST /auth/verify-phone` - Return success if already verified

2. **State toggle endpoints:**
   - `POST /auth/2fa/enable` - Return success if already enabled
   - `POST /auth/2fa/disable` - Return success if already disabled

3. **Resend endpoints:**
   - `POST /auth/resend-email-verification` - Allow resending or return success if verified
   - `POST /auth/resend-phone-verification` - Allow resending or return success if verified

4. **Logout endpoints (already idempotent):**
   - `POST /auth/logout` - Uses `updateMany`, safe to call multiple times
   - `POST /auth/logout-all` - Uses `updateMany`, safe to call multiple times

**Implementation pattern:**

```typescript
// ❌ BAD: Throws error if already in desired state
if (user.emailVerified) {
  throw new AppError('Email already verified', 400, 'EMAIL_ALREADY_VERIFIED');
}

// ✅ GOOD: Returns success if already in desired state
if (user.emailVerified) {
  return {
    message: 'Email already verified',
    alreadyVerified: true
  };
}
```

**For security-sensitive operations (like disable2FA):**
Still verify credentials even if already disabled to prevent information leakage:

```typescript
if (!user.twoFactorEnabled) {
  // Still verify password for security
  const isValidPassword = await verifyPassword(password, user.passwordHash);
  if (!isValidPassword) {
    throw new AuthenticationError('Password is incorrect');
  }
  return {
    message: '2FA already disabled',
    alreadyDisabled: true
  };
}
```

## Project-Specific Conventions

### File Naming

- `*.service.ts`: Business logic class
- `*.controller.ts`: Route handler exports (functions, not classes)
- `*.routes.ts`: Express Router with route definitions
- `*.validator.ts`: Zod schema exports
- `*.middleware.ts`: Express middleware functions

### Async Error Handling

Controllers must use `asyncHandler` wrapper from `src/middleware/errorHandler.ts`:

```typescript
export const login = asyncHandler(async (req: AuthRequest, res: Response) => {
  // No try-catch needed; asyncHandler wraps and forwards errors
  const result = await authService.login(...);
  res.json({ success: true, data: result });
});
```

This prevents unhandled promise rejections.

### Request/Response Format

All responses follow a consistent structure:

```json
{
  "success": true|false,
  "data": { ... },
  "error": { "code": "ERROR_CODE", "message": "...", "details": [...] }
}
```

### API Versioning

Routes are prefixed with `/api/v1/` via `config.apiVersion`. Update in `.env` or `src/config/index.ts`.

### Service Dependency Injection

Services are instantiated in controllers and middleware; no container. Example:

```typescript
const authService = new AuthService();
const result = await authService.login({...});
```

### External Service Integration

- **Email**: `NotificationService.sendEmail()` or `sendEmailImmediate()` (queued via BullMQ)
- **SMS**: `NotificationService.sendSMS()` (via Twilio)
- **Payments**: Stripe integration in `src/services/payment.service.ts`
- **KYC**: External API calls in `src/services/` (e.g., identity verification)

## Cross-Component Communication

### Database Communication

Always use Prisma ORM in `src/config/database.ts`:

```typescript
const user = await prisma.user.findUnique({ where: { id: userId } });
```

Never use raw SQL except for complex queries (rare).

### Session Management

JWT tokens paired with Redis-backed `Session` records in DB. Always validate session exists:

```typescript
const session = await prisma.session.findFirst({
  where: { token, userId, isActive: true, expiresAt: { gt: new Date() } },
});
```

### Queue Processing (BullMQ)

Email, SMS, and async jobs use BullMQ queues configured in `src/config/queue.ts`:

```typescript
await emailQueue.add('send-email', { to, subject, html }, { priority: 1 });
```

Workers process jobs asynchronously; safe for slow external APIs.

### Rate Limiting

`express-rate-limit` middleware in `src/middleware/rateLimiter.ts`:

- `apiLimiter`: 100 requests/15 min per IP (applied to all `/api/v1/` routes)
- `loginLimiter`: 10 requests/15 min per IP (stricter for login endpoint)
- Custom limiters can be added per-route

## Critical Files to Know

- `src/app.ts`: Express app setup, middleware stacks, route mounting
- `src/config/index.ts`: All configuration and env validation
- `src/middleware/errorHandler.ts`: `AppError` class and global error handler
- `src/middleware/auth.ts`: JWT validation and `AuthRequest` type
- `src/utils/security.ts`: Password hashing (prehash + bcrypt), JWT generation, 2FA
- `src/services/auth.service.ts`: Registration, login, 2FA, password reset with audit logging
- `src/services/notification.service.ts`: Email/SMS delivery (queued and immediate)
- `prisma/schema.prisma`: All data models, enums (UserStatus, KYCStatus, etc.)
- `tsconfig.json`: TypeScript compilation config (strict mode enabled)

## Common Pitfalls to Avoid

1. **Missing validation**: ALL routes MUST have `validate(schema)` middleware - never trust `req.body`, `req.query`, or `req.params`
2. **Missing authentication**: Protected routes MUST use `authenticate` middleware - never access user data without auth
3. **Authorization bypass**: Users can ONLY access their own data - always use `req.user!.id`, never accept userId from params/body
4. **Admin overreach**: Admins CANNOT modify user passwords, emails, 2FA settings - only users can modify these
5. **Forgetting audit logs**: EVERY action MUST be logged with user, action, metadata, timestamp, IP, and user agent
6. **Not using asyncHandler**: Controllers without `asyncHandler` will leak unhandled promise rejections
7. **Non-idempotent endpoints**: State management endpoints (verify, enable/disable) MUST return success if already in desired state
8. **Hardcoding secrets**: All credentials go in `.env` and `src/config/index.ts`
9. **Not checking session validity**: Always verify session exists in DB after JWT verification
10. **Mixed response formats**: Always use `{ success, data, error }` structure
11. **Forgetting pagination**: List endpoints should accept `skip`/`take` query params for performance

## Quick Start: Adding a New Endpoint

### 1. Create Zod Validator (`src/validators/newfeature.validator.ts`)

```typescript
import { z } from 'zod';

export const newFeatureSchema = z.object({
  body: z.object({
    name: z.string().min(1, 'Name required'),
    value: z.number().positive('Must be positive'),
  }),
});
```

### 2. Create Service Method (`src/services/newfeature.service.ts`)

```typescript
import { prisma } from '../config/database';
import { AppError, AuthorizationError, NotFoundError } from '../middleware/errorHandler';

export class NewFeatureService {
  async createFeature(userId: string, data: any) {
    const feature = await prisma.feature.create({
      data: { userId, ...data },
    });

    // ✅ REQUIRED: Audit logging
    await this.auditLog(
      userId,
      'CREATE_FEATURE',
      { featureId: feature.id, data },
      'Feature',
      feature.id
    );

    return feature;
  }

  async getFeature(userId: string, featureId: string) {
    const feature = await prisma.feature.findUnique({
      where: { id: featureId },
    });

    if (!feature) {
      throw new NotFoundError('Feature not found');
    }

    // ✅ REQUIRED: User can only access their own data
    if (feature.userId !== userId) {
      throw new AuthorizationError('You can only access your own features');
    }

    return feature;
  }

  async updateFeature(adminUserId: string, featureId: string, data: any) {
    const feature = await prisma.feature.findUnique({
      where: { id: featureId },
    });

    if (!feature) {
      throw new NotFoundError('Feature not found');
    }

    // ✅ REQUIRED: Check if admin or owner
    const admin = await prisma.user.findUnique({ where: { id: adminUserId } });
    const isOwner = feature.userId === adminUserId;
    const isAdmin = admin?.role === 'ADMIN';

    if (!isOwner && !isAdmin) {
      throw new AuthorizationError('Insufficient permissions');
    }

    // ✅ Admin limitations: Cannot modify certain fields
    if (isAdmin && !isOwner) {
      // Admin cannot modify sensitive user-only fields
      delete data.sensitiveField;
      delete data.userOnlyField;
    }

    const updated = await prisma.feature.update({
      where: { id: featureId },
      data,
    });

    // ✅ REQUIRED: Audit logging with admin info
    await this.auditLog(
      adminUserId,
      isAdmin ? 'ADMIN_UPDATE_FEATURE' : 'UPDATE_FEATURE',
      {
        featureId,
        changes: data,
        isAdminAction: isAdmin
      },
      'Feature',
      featureId
    );

    return updated;
  }

  // ✅ REQUIRED: Audit log helper method
  private async auditLog(
    userId: string,
    action: string,
    meta?: any,
    entity?: string,
    entityId?: string
  ) {
    await prisma.auditLog.create({
      data: {
        userId,
        action,
        entity: entity || '',
        entityId,
        changes: meta ? JSON.stringify(meta) : undefined,
        ipAddress: '',
        userAgent: '',
      },
    });
  }
}
```

### 3. Create Controller Handler (`src/controllers/newfeature.controller.ts`)

```typescript
import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { NewFeatureService } from '../services/newfeature.service';

const service = new NewFeatureService();

// ✅ User creates their own feature (uses req.user!.id)
export const createFeature = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await service.createFeature(req.user!.id, req.body);
  res.status(201).json({ success: true, data: result });
});

// ✅ User can only get their own feature
export const getFeature = asyncHandler(async (req: AuthRequest, res: Response) => {
  const feature = await service.getFeature(req.user!.id, req.params.id);
  res.json({ success: true, data: feature });
});

// ✅ Admin can update but service will enforce limitations
export const updateFeature = asyncHandler(async (req: AuthRequest, res: Response) => {
  const feature = await service.updateFeature(
    req.user!.id,        // Admin who is making the change
    req.params.id,       // Target feature ID
    req.body
  );
  res.json({ success: true, data: feature });
});
```

### 4. Add Route (`src/routes/newfeature.routes.ts`)

```typescript
import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validator';
import { newFeatureSchema } from '../validators/newfeature.validator';
import * as controller from '../controllers/newfeature.controller';

const router = Router();
router.post('/', authenticate, validate(newFeatureSchema), controller.createFeature);
export default router;
```

### 5. Mount Route in `src/app.ts`

```typescript
import newFeatureRoutes from './routes/newfeature.routes';
app.use(`${apiPrefix}/newfeature`, newFeatureRoutes);
```

### 6. Add Migration (if needed)

```bash
npx prisma migrate dev --name add_feature_table
```

Update `prisma/schema.prisma` first, then run command above.

## Testing Strategy

### Unit Test Example (`tests/unit/newfeature.service.test.ts`)

```typescript
import { NewFeatureService } from '../../src/services/newfeature.service';

describe('NewFeatureService', () => {
  it('should create feature with valid data', async () => {
    const service = new NewFeatureService();
    const result = await service.createFeature('user-123', { name: 'test', value: 10 });
    expect(result.id).toBeDefined();
  });
});
```

### E2E Test Example (`tests/e2e/newfeature.e2e.test.ts`)

```typescript
describe('POST /api/v1/newfeature', () => {
  it('should require authentication', async () => {
    const res = await request(app).post('/api/v1/newfeature').send({});
    expect(res.status).toBe(401);
  });
});
```

## Troubleshooting & Debugging

### Common Issues

**TypeScript Compilation Error: `Cannot find module`**

- Run `npm run prisma:generate` to regenerate Prisma types
- Clear `dist/` folder: `rm -rf dist` then `npm run build`

**`AuthRequest` not available in controller**

- Import from `src/middleware/auth.ts`: `import { AuthRequest } from '../middleware/auth'`
- Ensure route uses `authenticate` middleware before controller

**Prisma migration conflicts**

- Reset development database: `npx prisma migrate reset --force` (⚠️ deletes data)
- Check for uncommitted migration files in `prisma/migrations/`

**Session/Token expiration in tests**

- Use `generateAccessToken()` and `generateRefreshToken()` from `src/utils/security.ts`
- Store tokens in test fixtures, inject via `Authorization: Bearer <token>` header

**Email/SMS not sending (development)**

- Check `.env` has valid `SENDGRID_API_KEY` and `TWILIO_ACCOUNT_SID`
- Verify Redis is running (`redis-cli ping` returns `PONG`)
- Check BullMQ worker logs: `npm run dev` shows queue activity

### Debugging Tips

**Enable verbose logging**
Set `LOG_LEVEL=debug` in `.env`, then:

```bash
npm run dev 2>&1 | grep -i "debug\|error"
```

**Inspect database state**

```bash
npm run prisma:studio  # Opens GUI for browsing tables
```

**Check queue jobs**
Install redis-cli and monitor queue:

```bash
redis-cli
> KEYS bull:* # See all Bull queues
> LRANGE bull:email:* 0 -1 # View email queue
```

**Validate JWT token manually**

```typescript
import { verifyToken } from './src/utils/security';
const decoded = verifyToken(token);
console.log(decoded); // { userId, iat, exp }
```

## Data Models Reference

Key Prisma models in `prisma/schema.prisma`:

- **User**: Core user entity, stores auth, KYC, 2FA data
- **Session**: JWT + refresh token pairing, TTL validation
- **AuditLog**: All sensitive action trails (login, password, 2FA)
- **Policy**: Insurance policies with status lifecycle
- **Claim**: Claims submission and processing
- **Payment**: Stripe integration, payment status tracking
- **Beneficiary**: Policy beneficiary data
- **Product**: Insurance products (Travel, Health, Device, Gig Worker)
- **Quote**: Temporary quote calculations (expires per config)

Always check schema for **required vs optional fields** before creating/updating records.

## Deployment Checklist

- [ ] All env vars set in production (`.env`)
- [ ] Database migrations applied: `npx prisma migrate deploy`
- [ ] Redis URL configured and running
- [ ] Stripe/Twilio/SendGrid keys valid
- [ ] Seed production data if needed: `npm run prisma:seed`
- [ ] Run tests: `npm test`
- [ ] Build: `npm run build`
- [ ] Start: `npm start` or `docker-compose up -d`
- [ ] Health check: `curl http://localhost:3000/health`
