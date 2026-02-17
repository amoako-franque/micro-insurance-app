# Micro Insurance App

A production-ready micro-insurance platform built with Node.js, TypeScript, Express, Prisma, and PostgreSQL. Offers travel, health top-up, device, and gig worker insurance with instant policy issuance and automated claims processing.

## 🚀 Features

- **Multiple Insurance Products**: Travel, Health Top-Up, Device, and Gig Worker insurance
- **Real-time Quote Calculation**: Dynamic premium calculation based on risk factors
- **Instant Policy Issuance**: Automated policy creation and activation
- **Claims Management**: Automated claims processing with fraud detection
- **Payment Processing**: Stripe integration for secure payments
- **Beneficiary Management**: Add and manage policy beneficiaries
- **OAuth Authentication**: Google and Apple Sign-In support
- **Comprehensive API**: RESTful API with Swagger documentation
- **Security First**: JWT authentication, rate limiting, input validation, audit logging
- **Production Ready**: Docker support, logging, error handling, health checks

## 📋 Prerequisites

- Node.js 20+
- PostgreSQL 16+
- Redis 7+
- npm or yarn

## 🛠️ Installation

### Local Development

1. **Clone the repository**
```bash
git clone <repository-url>
cd micro-insurance-app
```

2. **Install dependencies**
```bash
npm install
```

3. **Setup environment variables**
```bash
cp .env.example .env
# Edit .env with your configuration
```

4. **Setup database**
```bash
# Generate Prisma client
npx prisma generate

# Run migrations
npx prisma migrate dev

# Seed database
npm run prisma:seed
```

5. **Start development server**
```bash
npm run dev
```

The API will be available at `http://localhost:3000`

### Docker Deployment

1. **Build and run with Docker Compose**
```bash
docker-compose up -d
```

2. **Run migrations**
```bash
docker-compose exec app npx prisma migrate deploy
docker-compose exec app npm run prisma:seed
```

## 📚 API Documentation

Once the server is running, access the Swagger documentation at:
```
http://localhost:3000/api-docs
```

## 🔑 Environment Variables

Key environment variables (see `.env.example` for complete list):

```env
# Server
NODE_ENV=development
PORT=3000

# Database
DATABASE_URL=postgresql://user:password@localhost:5432/micro_insurance

# Redis
REDIS_URL=redis://localhost:6379

# JWT
JWT_SECRET=your-secret-key
REFRESH_TOKEN_SECRET=your-refresh-secret

# Stripe
STRIPE_SECRET_KEY=your-stripe-secret-key
STRIPE_WEBHOOK_SECRET=your-webhook-secret

# Email (SendGrid)
SENDGRID_API_KEY=your-sendgrid-key

# SMS (Twilio)
TWILIO_ACCOUNT_SID=your-twilio-sid
TWILIO_AUTH_TOKEN=your-twilio-token
```

## 🏗️ Project Structure

```
src/
├── config/          # Configuration files
├── controllers/     # Route controllers
├── middleware/      # Express middleware
├── services/        # Business logic
├── routes/          # API routes
├── validators/      # Request validation schemas
├── utils/           # Utility functions
├── types/           # TypeScript types
├── app.ts           # Express app setup
└── server.ts        # Server entry point

prisma/
├── schema.prisma    # Database schema
└── seed.ts          # Database seeding

tests/
├── unit/            # Unit tests
├── integration/     # Integration tests
└── e2e/             # End-to-end tests
```

## 🧪 Testing

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run specific test suites
npm run test:unit
npm run test:integration
npm run test:e2e

# Generate coverage report
npm test -- --coverage
```

## 📦 Available Scripts

```bash
npm run dev          # Start development server
npm run build        # Build for production
npm start            # Start production server
npm test             # Run tests
npm run lint         # Run ESLint
npm run lint:fix     # Fix ESLint errors
npm run format       # Format code with Prettier
npm run prisma:generate  # Generate Prisma client
npm run prisma:migrate   # Run database migrations
npm run prisma:seed      # Seed database
npm run prisma:studio    # Open Prisma Studio
npm run docker:build     # Build Docker image
npm run docker:up        # Start Docker containers
npm run docker:down      # Stop Docker containers
```

## 🔒 Security Features

- **Authentication**: JWT-based authentication with refresh tokens
- **Authorization**: Role-based access control
- **Rate Limiting**: Endpoint-specific rate limits
- **Input Validation**: Zod schema validation
- **SQL Injection Prevention**: Prisma ORM parameterized queries
- **XSS Protection**: Helmet middleware
- **CORS**: Configurable CORS policy
- **Audit Logging**: Complete audit trail of all actions
- **Password Hashing**: bcrypt with configurable rounds
- **Session Management**: Redis-backed session storage

## 📊 API Endpoints

### Authentication
- `POST /api/v1/auth/register` - Register new user
- `POST /api/v1/auth/login` - Login user
- `POST /api/v1/auth/refresh` - Refresh access token
- `POST /api/v1/auth/logout` - Logout user
- `GET /api/v1/auth/profile` - Get user profile
- `PUT /api/v1/auth/profile` - Update user profile
- `POST /api/v1/auth/change-password` - Change password
- `GET /api/v1/auth/google` - Google Sign-In
- `GET /api/v1/auth/google/callback` - Google OAuth callback
- `POST /api/v1/auth/apple` - Apple Sign-In
- `POST /api/v1/auth/apple/callback` - Apple OAuth callback

### Products
- `GET /api/v1/products` - List all products
- `GET /api/v1/products/:id` - Get product details

### Quotes
- `POST /api/v1/quotes/calculate` - Calculate quote
- `GET /api/v1/quotes/:id` - Get quote
- `POST /api/v1/quotes/:id/accept` - Accept quote

### Policies
- `POST /api/v1/policies` - Create policy
- `GET /api/v1/policies` - List user policies
- `GET /api/v1/policies/:id` - Get policy details
- `PUT /api/v1/policies/:id/renew` - Renew policy
- `DELETE /api/v1/policies/:id` - Cancel policy
- `POST /api/v1/policies/:id/beneficiaries` - Add beneficiary

### Claims
- `POST /api/v1/claims` - Submit claim
- `GET /api/v1/claims` - List user claims
- `GET /api/v1/claims/:id` - Get claim details
- `POST /api/v1/claims/:id/documents` - Upload documents

### Payments
- `POST /api/v1/payments` - Create payment
- `GET /api/v1/payments` - List user payments
- `GET /api/v1/payments/:id` - Get payment details
- `POST /api/v1/payments/:id/refund` - Process refund
- `POST /api/v1/payments/webhook` - Stripe webhook

### Beneficiaries
- `POST /api/v1/beneficiaries` - Create beneficiary
- `GET /api/v1/beneficiaries` - List user beneficiaries
- `GET /api/v1/beneficiaries/:id` - Get beneficiary
- `PUT /api/v1/beneficiaries/:id` - Update beneficiary
- `DELETE /api/v1/beneficiaries/:id` - Delete beneficiary

## 🏥 Health Check

```bash
curl http://localhost:3000/health
```

Response:
```json
{
  "success": true,
  "data": {
    "status": "healthy",
    "timestamp": "2024-01-01T00:00:00.000Z",
    "uptime": 123.456,
    "environment": "development"
  }
}
```

## 🐳 Docker

### Build Image
```bash
docker build -t micro-insurance-app .
```

### Run Container
```bash
docker run -p 3000:3000 --env-file .env micro-insurance-app
```

### Docker Compose
```bash
# Start all services
docker-compose up -d

# View logs
docker-compose logs -f app

# Stop all services
docker-compose down
```

## 📝 License

MIT

## 🤝 Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📧 Support

For support, email support@insurance.com or open an issue in the repository.

## 🙏 Acknowledgments

- Built with industry best practices
- Follows OWASP security guidelines
- Implements PCI DSS compliance for payments
- GDPR compliant data handling
