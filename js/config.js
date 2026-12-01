// Public settings. The anon key is designed to be public: Row Level Security in the database
// makes sure each signed-in person can only read and write their own row.
// NEVER put the service_role key here.
export const SUPABASE_URL = "";
export const SUPABASE_ANON_KEY = "";
