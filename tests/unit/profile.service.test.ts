import { ProfileService } from '../../src/services/profile.service';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('ProfileService', () => {
    let profileService: ProfileService;
    let user: any;

    beforeAll(async () => {
        profileService = new ProfileService();
        user = await TestFactory.createUser();
    });

    afterAll(async () => {
        await prisma.kYCDocument.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('getProfile', () => {
        it('should return user profile', async () => {
            const profile = await profileService.getProfile(user.id);
            expect(profile).toBeDefined();
            expect(profile.id).toBe(user.id);
        });

        it('should include profile completion status', async () => {
            const profile = await profileService.getProfile(user.id);
            expect(profile.completion).toBeDefined();
            expect(profile.completion.percentage).toBeGreaterThanOrEqual(0);
        });
    });

    describe('updateProfile', () => {
        it('should update user profile', async () => {
            const updates = {
                firstName: 'Updated',
                lastName: 'Name',
                city: 'New York',
            };

            const updated = await profileService.updateProfile(user.id, updates);
            expect(updated.firstName).toBe(updates.firstName);
            expect(updated.lastName).toBe(updates.lastName);
            expect(updated.city).toBe(updates.city);
        });
    });
});

