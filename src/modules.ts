import type { Env, Role, Session } from "./auth";
import { handleCalendar, readSharedCalendar } from "./calendar";
import { calendarKey, clearCalendarPath, googleCallbackPath, googleImportPath } from "./calendar/paths";
import { handleDagrapport } from "./dagrapport";
import { reportExportPath, reportKey } from "./dagrapport/paths";
import { handleLists } from "./lists";
import { listsKey } from "./lists/model";
import { handleMonumentSquare } from "./monument-square";
import { api as squareApi, key as squareKey } from "./monument-square/model";
import type { Appearance } from "./preferences";
import { handleSharedApps } from "./sharing";
import { sharedAppsKey, sharedAppViewPath, type SharedAppView } from "./sharing/paths";
import { handleSpoonPlanner, readSharedSpoonPlanner } from "./spoon-planner";
import { spoonPlannerKey } from "./spoon-planner/pages";

export interface ModuleRequest {
  request: Request;
  env: Env;
  origin: URL;
  session: Session;
  appearance: Appearance;
}

interface ReadOnlyApp {
  scope: string;
  open: (context: ModuleRequest, view: SharedAppView) => Promise<Response>;
}

export type FeatureModule = {
  key: string;
  title: string;
  description: string;
  role?: Role;
  readOnly?: ReadOnlyApp;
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
    routes: [{ path: googleImportPath, form: true }, { path: googleCallbackPath }, { path: clearCalendarPath, form: true }],
    readOnly: {
      scope: "appointment details, Calendar notes, and imported event descriptions",
      open: readSharedCalendar,
    },
  },
  {
    key: spoonPlannerKey,
    title: "Spoon Planner",
    description: "See your appointments and plan how much energy they may take or restore.",
    handle: handleSpoonPlanner,
    readOnly: {
      scope: "appointment summaries, anticipated moods, spoon estimates, and plan notes",
      open: readSharedSpoonPlanner,
    },
  },
  {
    key: reportKey,
    title: "Dagrapport",
    description: "Record how your day went and link entries to appointments.",
    handle: handleDagrapport,
    routes: [{ path: reportExportPath }],
    readOnly: {
      scope: "logged activities, saved times, actual moods and spoon values, and report notes",
      open: handleDagrapport,
    },
  },
  {
    key: listsKey,
    title: "Lists",
    description: "Make checklists and priority lists that you can edit together.",
    handle: handleLists,
  },
  {
    key: squareKey,
    title: "Monument Square",
    description: "Meet other builders, learn trades and construct two monuments in a shared world.",
    handle: handleMonumentSquare,
    routes: [{ path: squareApi, form: true }],
  },
  {
    key: sharedAppsKey,
    title: "Shared apps",
    description: "Request permission to open another account’s apps in read-only mode.",
    handle: handleSharedApps,
    routes: [{ path: sharedAppViewPath }],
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

export type ShareableModule = FeatureModule & { readOnly: ReadOnlyApp };

export function shareableModules() {
  return modules.filter((module): module is ShareableModule => module.readOnly !== undefined);
}
