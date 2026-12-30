import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import { createDb } from './client';
import {
  accounts,
  buildings,
  departments,
  floors,
  roomCategories,
  rooms,
  employees,
  hotelSettings,
  hotels,
  permissions,
  rolePermissions,
  roles,
  stockLocations,
  units,
  userRoles,
  users
} from './schema/index';
import { DEFAULT_ROLES, PERMISSIONS } from '@hms/shared';

const HOTEL_CODE = 'RIO';
const HOTEL_NAME = 'Rio Suites & Hotel';

const STARTER_DEPARTMENTS = [
  { code: 'FRONT_OFFICE', name: 'Front Office' },
  { code: 'RESTAURANT', name: 'Restaurant' },
  { code: 'BAR', name: 'Bar' },
  { code: 'KITCHEN', name: 'Kitchen' },
  { code: 'STORES', name: 'Stores' },
  { code: 'ACCOUNTS', name: 'Accounts' },
  { code: 'MANAGEMENT', name: 'Management' }
];

const STARTER_UNITS = [
  { code: 'PCS', name: 'Pieces' },
  { code: 'BTL', name: 'Bottles' },
  { code: 'CRATE', name: 'Crates' },
  { code: 'CARTON', name: 'Cartons' },
  { code: 'LTR', name: 'Litres' },
  { code: 'ML', name: 'Millilitres' },
  { code: 'KG', name: 'Kilograms' },
  { code: 'G', name: 'Grams' },
  { code: 'BUNCH', name: 'Bunches' },
  { code: 'PKT', name: 'Packets' }
];

const STARTER_LOCATIONS = [
  { code: 'BAR_STORE', name: 'Bar Store' },
  { code: 'MAIN_KITCHEN', name: 'Main Kitchen' },
  { code: 'RESTAURANT_STORE', name: 'Restaurant Store' },
  { code: 'GENERAL_STORE', name: 'General Store' }
];

const STARTER_ACCOUNTS = [
  // Assets
  { code: '1000', name: 'Cash at Hand', type: 'asset', normalBalance: 'debit' },
  { code: '1005', name: 'Cash – Office', type: 'asset', normalBalance: 'debit' },
  { code: '1010', name: 'MTN Mobile Money', type: 'asset', normalBalance: 'debit' },
  { code: '1020', name: 'Airtel Money', type: 'asset', normalBalance: 'debit' },
  { code: '1030', name: 'Bank – Main', type: 'asset', normalBalance: 'debit' },
  { code: '1100', name: 'Accounts Receivable', type: 'asset', normalBalance: 'debit' },
  { code: '1200', name: 'Inventory', type: 'asset', normalBalance: 'debit' },
  { code: '1300', name: 'Prepaid Expenses', type: 'asset', normalBalance: 'debit' },
  { code: '1500', name: 'Fixed Assets', type: 'asset', normalBalance: 'debit' },
  // Liabilities
  { code: '2000', name: 'Accounts Payable', type: 'liability', normalBalance: 'credit' },
  { code: '2100', name: 'Customer Deposits', type: 'liability', normalBalance: 'credit' },
  { code: '2200', name: 'Loans Payable', type: 'liability', normalBalance: 'credit' },
  { code: '2300', name: 'Accrued Salaries', type: 'liability', normalBalance: 'credit' },
  // Equity
  { code: '3000', name: "Owner's Capital", type: 'equity', normalBalance: 'credit' },
  { code: '3100', name: 'Retained Earnings', type: 'equity', normalBalance: 'credit' },
  // Revenue
  { code: '4000', name: 'Room Revenue', type: 'revenue', normalBalance: 'credit' },
  { code: '4010', name: 'Restaurant Revenue', type: 'revenue', normalBalance: 'credit' },
  { code: '4020', name: 'Bar Revenue', type: 'revenue', normalBalance: 'credit' },
  { code: '4030', name: 'Event/Venue Revenue', type: 'revenue', normalBalance: 'credit' },
  { code: '4040', name: 'Other Income', type: 'revenue', normalBalance: 'credit' },
  // Expenses
  { code: '5000', name: 'COGS', type: 'expense', normalBalance: 'debit' },
  { code: '5100', name: 'Salaries & Wages', type: 'expense', normalBalance: 'debit' },
  { code: '5110', name: 'Rent', type: 'expense', normalBalance: 'debit' },
  { code: '5120', name: 'Utilities', type: 'expense', normalBalance: 'debit' },
  { code: '5130', name: 'Repairs & Maintenance', type: 'expense', normalBalance: 'debit' },
  { code: '5140', name: 'Transport', type: 'expense', normalBalance: 'debit' },
  { code: '5150', name: 'Supplies', type: 'expense', normalBalance: 'debit' },
  { code: '5160', name: 'Interest Expense', type: 'expense', normalBalance: 'debit' },
  { code: '5170', name: 'Wastage/Breakages', type: 'expense', normalBalance: 'debit' },
  { code: '5180', name: 'Cash Shortage', type: 'expense', normalBalance: 'debit' },
  { code: '5190', name: 'Bank Charges', type: 'expense', normalBalance: 'debit' }
];

const STARTER_ACCOMMODATION = {
  building: { code: 'MAIN', name: 'Main Building' },
  floor: { level: 0, name: 'Ground Floor' },
  category: { code: 'STD', name: 'Standard Room', baseRate: '100000.00' },
  roomNumbers: ['101', '102', '103', '104']
};

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required. See packages/db/.env.example');

  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword || adminPassword.length < 10) {
    throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (min 10 characters) in packages/db/.env');
  }

  const { db, sql } = createDb(url);
  try {
    await db.transaction(async (tx) => {
      await tx.insert(permissions).values(PERMISSIONS).onConflictDoNothing();

      const existingHotel = await tx.select().from(hotels).where(eq(hotels.code, HOTEL_CODE)).limit(1);
      let hotel = existingHotel[0];
      if (!hotel) {
        const inserted = await tx.insert(hotels).values({ code: HOTEL_CODE, name: HOTEL_NAME }).returning();
        hotel = inserted[0]!;
      }
      await tx.insert(hotelSettings).values({ hotelId: hotel.id }).onConflictDoNothing();

      for (const d of STARTER_DEPARTMENTS) {
        await tx
          .insert(departments)
          .values({ hotelId: hotel.id, code: d.code, name: d.name })
          .onConflictDoNothing();
      }

      for (const u of STARTER_UNITS) {
        await tx
          .insert(units)
          .values({ hotelId: hotel.id, code: u.code, name: u.name })
          .onConflictDoNothing();
      }

      for (const l of STARTER_LOCATIONS) {
        await tx
          .insert(stockLocations)
          .values({ hotelId: hotel.id, code: l.code, name: l.name })
          .onConflictDoNothing();
      }

      for (const a of STARTER_ACCOUNTS) {
        await tx
          .insert(accounts)
          .values({
            hotelId: hotel.id,
            code: a.code,
            name: a.name,
            type: a.type,
            normalBalance: a.normalBalance
          })
          .onConflictDoNothing();
      }

      await tx.insert(buildings)
        .values({ hotelId: hotel.id, code: STARTER_ACCOMMODATION.building.code, name: STARTER_ACCOMMODATION.building.name })
        .onConflictDoNothing();
      const bRow = (await tx.select().from(buildings)
        .where(and(eq(buildings.hotelId, hotel.id), eq(buildings.code, STARTER_ACCOMMODATION.building.code)))
        .limit(1))[0]!;

      await tx.insert(floors)
        .values({ hotelId: hotel.id, buildingId: bRow.id, level: STARTER_ACCOMMODATION.floor.level, name: STARTER_ACCOMMODATION.floor.name })
        .onConflictDoNothing();
      const fRow = (await tx.select().from(floors)
        .where(and(eq(floors.hotelId, hotel.id), eq(floors.buildingId, bRow.id), eq(floors.level, STARTER_ACCOMMODATION.floor.level)))
        .limit(1))[0]!;

      await tx.insert(roomCategories)
        .values({
          hotelId: hotel.id,
          code: STARTER_ACCOMMODATION.category.code,
          name: STARTER_ACCOMMODATION.category.name,
          baseRate: STARTER_ACCOMMODATION.category.baseRate
        })
        .onConflictDoNothing();
      const cRow = (await tx.select().from(roomCategories)
        .where(and(eq(roomCategories.hotelId, hotel.id), eq(roomCategories.code, STARTER_ACCOMMODATION.category.code)))
        .limit(1))[0]!;

      for (const num of STARTER_ACCOMMODATION.roomNumbers) {
        await tx.insert(rooms)
          .values({ hotelId: hotel.id, buildingId: bRow.id, floorId: fRow.id, categoryId: cRow.id, roomNumber: num })
          .onConflictDoNothing();
      }

      const roleIdByCode = new Map<string, string>();
      for (const template of DEFAULT_ROLES) {
        const existing = await tx
          .select()
          .from(roles)
          .where(and(eq(roles.hotelId, hotel.id), eq(roles.code, template.code)))
          .limit(1);
        let role = existing[0];
        if (!role) {
          const inserted = await tx
            .insert(roles)
            .values({
              hotelId: hotel.id,
              code: template.code,
              name: template.name,
              description: template.description,
              isSystem: true
            })
            .returning();
          role = inserted[0]!;
        }
        roleIdByCode.set(template.code, role.id);
        const codes = template.permissions === 'all' ? PERMISSIONS.map((p) => p.code) : template.permissions;
        if (codes.length > 0) {
          await tx
            .insert(rolePermissions)
            .values(codes.map((code) => ({ roleId: role.id, permissionCode: code })))
            .onConflictDoNothing();
        }
      }

      const existingAdmin = await tx
        .select()
        .from(users)
        .where(and(eq(users.hotelId, hotel.id), eq(users.email, adminEmail)))
        .limit(1);

      if (existingAdmin[0]) {
        console.log(`Admin user already exists: ${adminEmail} (password not changed)`);
      } else {
        const passwordHash = await bcrypt.hash(adminPassword, 10);
        const insertedUser = await tx
          .insert(users)
          .values({ hotelId: hotel.id, email: adminEmail, passwordHash, mustChangePassword: false })
          .returning();
        const admin = insertedUser[0]!;

        await tx.insert(employees).values({
          hotelId: hotel.id,
          userId: admin.id,
          employeeNumber: 'EMP-0001',
          firstName: 'System',
          lastName: 'Administrator'
        });

        const directorRoleId = roleIdByCode.get('director');
        if (directorRoleId) {
          await tx.insert(userRoles).values({ userId: admin.id, roleId: directorRoleId }).onConflictDoNothing();
        }
        console.log(`Created admin user: ${adminEmail}`);
      }

      console.log(`Seed complete for hotel ${HOTEL_CODE} (${HOTEL_NAME})`);
    });
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});