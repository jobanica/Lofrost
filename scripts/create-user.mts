// Creates a login account from the command line. Use it once to create the first admin:
//   npm run user:create -- --role admin --name "Owner Name" --mobile 09171234567 --pin 123456
import { parseArgs } from "node:util";
import { ensureUser, serviceClient, type Role } from "./lib/users";

const { values } = parseArgs({
  options: {
    role: { type: "string" },
    name: { type: "string" },
    mobile: { type: "string" },
    pin: { type: "string" },
  },
});

const role = values.role as Role | undefined;
if (!role || !["admin", "staff", "partner"].includes(role) || !values.name || !values.mobile || !values.pin) {
  console.error('Usage: npm run user:create -- --role admin|staff|partner --name "Full Name" --mobile 0917... --pin 123456');
  process.exit(1);
}

const id = await ensureUser(serviceClient(), {
  role,
  fullName: values.name,
  mobile: values.mobile,
  pin: values.pin,
});
console.log(`OK: ${role} account ready (user id ${id}).`);
