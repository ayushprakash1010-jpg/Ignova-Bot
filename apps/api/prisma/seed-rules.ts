import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function seedRules() {
  const existing = await prisma.calendarRule.count();
  if (existing > 0) {
    console.log('Calendar rules already seeded.');
    return;
  }

  await prisma.calendarRule.createMany({
    data: [
      {
        name: 'Max Posts Per Day',
        ruleType: 'MAX_PER_DAY',
        config: { max: 2 },
        description:
          'Maximum number of posts allowed per day across LinkedIn channels.',
      },
      {
        name: 'Spacing',
        ruleType: 'SPACING',
        config: { minHours: 4 },
        description: 'Minimum spacing in hours between posts.',
      },
      {
        name: 'Allowed Times',
        ruleType: 'ALLOWED_TIMES',
        config: { startHour: 8, endHour: 20 },
        description:
          'Posts should only be scheduled between 8 AM and 8 PM IST.',
      },
    ],
  });
  console.log('Calendar rules seeded.');
}

seedRules()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
