// Mock for @prisma/client used in unit tests
// Provides the enum values and stubs needed by the controllers.

const Role = {
  SUPERADMIN: 'SUPERADMIN',
  ADMIN: 'ADMIN',
  USER: 'USER',
};

const Provider = {
  LOCAL: 'LOCAL',
  GOOGLE: 'GOOGLE',
  GITHUB: 'GITHUB',
};

const InviteStatus = {
  PENDING: 'PENDING',
  REJECTED: 'REJECTED',
  ACCEPTED: 'ACCEPTED',
};

const Status = {
  ACTIVE: 'ACTIVE',
  PAUSED: 'PAUSED',
};

const Interval = {
  month: 'month',
  year: 'year',
};

class PrismaClient {
  constructor() {}
  $connect() {}
  $disconnect() {}
}

module.exports = {
  Role,
  Provider,
  InviteStatus,
  Status,
  Interval,
  PrismaClient,
};
