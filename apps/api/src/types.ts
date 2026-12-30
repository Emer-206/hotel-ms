import type { Db, Sql } from '@hms/db';

export type AuthContext = {
  sessionId: string;
  userId: string;
  employeeId: string | null;
  hotelId: string;
  hotelCode: string;
  hotelName: string;
  email: string;
  roleCodes: string[];
  permissions: string[];
};

export type AppEnv = {
  Bindings: {
    DATABASE_URL?: string;
    HYPERDRIVE?: { connectionString: string };
    ENVIRONMENT?: string;
    WEB_ORIGIN?: string;
  };
  Variables: {
    db: Db;
    sql: Sql;
    auth: AuthContext;
  };
};