import React from 'react';
function icon(d) {
  return function Icon() {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      >
        <path d={d} />
      </svg>
    );
  };
}
export const LayoutDashboard = icon('M3 3h7v9H3z M14 3h7v5h-7z M3 16h7v5H3z M14 12h7v9h-7z');
export const Smartphone = icon('M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2z M11 18h2');
export const Boxes = icon('M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M8 5l8 5');
export const ShoppingBag = icon('M4 7h16l1 14H3z M8 9V6a4 4 0 0 1 8 0v3');
export const ArrowLeftRight = icon('M3 7h18l-4-4 M21 17H3l4 4');
export const Wallet = icon('M20 10V7H3v13h17v-5 M3 7V5l14-3v5 M21 10h-6v5h6z');
export const ChartNoAxesCombined = icon('M3 20v-4 M9 20v-7 M15 20v-4 M21 20V9 M3 11l6-6 6 4 6-6');
export const LogOut = icon('M10 3H3v18h7 M8 12h13l-5-5 M21 12l-5 5');
export const RefreshCw = icon('M21 10a9 9 0 1 0-1 7 M21 4v6h-6');
export const ArrowUpRight = icon('M5 19L19 5H6 M19 5v13');
export const ChevronLeft = icon('M15 5l-7 7 7 7');
export const ChevronRight = icon('M9 5l7 7-7 7');
export const Menu = icon('M3 6h18 M3 12h18 M3 18h18');
export const X = icon('M5 5l14 14 M19 5L5 19');
export const CalendarDays = icon('M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18 M8 15h1 M15 15h1');
