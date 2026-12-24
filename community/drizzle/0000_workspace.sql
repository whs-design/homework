CREATE TABLE profiles (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK(purpose IN ('shelf','compare','research')),
  created TEXT NOT NULL,
  seen TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES profiles(id),
  title TEXT NOT NULL,
  created TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX projects_owner ON projects(owner,created);
--> statement-breakpoint
CREATE TABLE books (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL REFERENCES projects(id),
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  year TEXT NOT NULL,
  category TEXT NOT NULL,
  color TEXT NOT NULL,
  note TEXT NOT NULL,
  created TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX books_project ON books(project,created);
--> statement-breakpoint
CREATE TABLE usage_counts (
  owner TEXT NOT NULL REFERENCES profiles(id),
  feature TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(owner,feature)
);
