/** True only for `/themes` and pathnames under `/themes/`. */
export function isThemePath(pathname: string): boolean {
  return pathname === "/themes" || pathname.startsWith("/themes/");
}
