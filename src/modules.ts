import type { Role, Session } from "./auth";
import { calendarKey, handleCalendar } from "./calendar";
import type { Appearance } from "./preferences";

export interface ModuleRequest {
  request: Request;
  db: D1Database;
  session: Session;
  appearance: Appearance;
}

export type FeatureModule = {
  key: string;
  title: string;
  description: string;
  role?: Role;
} & ({ render: () => string } | { handle: (context: ModuleRequest) => Promise<Response> });

export const modules: readonly FeatureModule[] = [
  {
    key: "hello-world",
    title: "Hello World",
    description: "Open a simple greeting, the first app on NineFold.",
    render: () => `<section class="panel greeting"><h1>Hello, world!</h1></section>`,
  },
  {
    key: calendarKey,
    title: "Calendar",
    description: "Plan your days with a private agenda for appointments and all-day events.",
    handle: handleCalendar,
  },
];

export function modulePath(module: FeatureModule) {
  return `/modules/${module.key}`;
}

export function appStorePath(module: FeatureModule) {
  return `/app-store/${module.key}`;
}

export function modulesForRole(role: Role) {
  return modules.filter((module) => !module.role || module.role === role);
}
