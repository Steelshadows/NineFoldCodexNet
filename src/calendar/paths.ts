export const calendarKey = "calendar";
export const calendarPath = `/modules/${calendarKey}`;
export const clearCalendarPath = `${calendarPath}/clear`;
export const googleImportPath = `${calendarPath}/import/google`;
export const googleCallbackPath = `${googleImportPath}/callback`;

export function clearCalendarUrl(day: string, source: string) {
  const query = new URLSearchParams({ day });
  if (source) query.set("source", source);
  return `${clearCalendarPath}?${query}`;
}
