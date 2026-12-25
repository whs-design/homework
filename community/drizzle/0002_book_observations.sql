CREATE TABLE book_observations (
  book TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  dimension TEXT NOT NULL,
  observation TEXT NOT NULL,
  PRIMARY KEY(book,dimension)
);
