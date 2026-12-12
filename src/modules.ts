import type { Env, Role, Session } from "./auth";
import { handleCalendar } from "./calendar";
import { calendarKey, googleCallbackPath, googleImportPath } from "./calendar/paths";
import type { Appearance } from "./preferences";
import { handleSpoonPlanner } from "./spoon-planner";
import { spoonPlannerKey } from "./spoon-planner/pages";

export interface ModuleRequest {
  request: Request;
  env: Env;
  origin: URL;
  session: Session;
  appearance: Appearance;
}

export type FeatureModule = {
  key: string;
  title: string;
  description: string;
  role?: Role;
} & ({ render: () => string } | {
  handle: (context: ModuleRequest) => Promise<Response>;
  routes?: readonly { path: string; form?: boolean }[];
});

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
    routes: [{ path: googleImportPath, form: true }, { path: googleCallbackPath }],
  },
  {
    key: spoonPlannerKey,
    title: "Spoon Planner",
    description: "See your appointments and plan how much energy they may take or restore.",
    handle: handleSpoonPlanner,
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
