/** The New Year greeting on the home page shows until the end of January 2027 (Amman time, UTC+3), then disappears by itself. */
export const NEW_YEAR_ENDS = Date.parse("2027-02-01T00:00:00+03:00");
export const showNewYear = (now = Date.now()) => now < NEW_YEAR_ENDS;
