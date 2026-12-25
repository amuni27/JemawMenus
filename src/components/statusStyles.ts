// Button styles shared by the status screens (AGF-S2-33)
const button = "inline-flex items-center rounded-full px-6 py-2.5 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ";
export const statusPrimaryClass = button + "bg-rose-600 text-white shadow hover:bg-rose-700 focus-visible:ring-rose-400";
export const statusSecondaryClass = button + "border border-gray-200 text-gray-700 hover:bg-gray-50 focus-visible:ring-rose-400";
/** A dish's 404: the restaurant's palette (AGF-S2-45), or Agafari Classic's green (AGF-S2-46) */
export const statusGuestClass = button + "mp-brand bg-emerald-700 text-white shadow hover:bg-emerald-800 focus-visible:ring-emerald-700";
