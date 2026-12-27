import { NextResponse, type NextRequest } from "next/server";
import { hasLocale, pickLocale } from "@/lib/i18n/config";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const first = pathname.split("/")[1] ?? "";
  if (hasLocale(first)) return;

  const locale = pickLocale(request.headers.get("accept-language"));
  const url = request.nextUrl.clone();
  url.pathname = "/" + locale + (pathname === "/" ? "" : pathname);
  return NextResponse.redirect(url);
}

export const config = {
  // 跳过内部路径、API 与带扩展名的静态文件
  matcher: ["/((?!_next|api|.*\\..*).*)"],
};
