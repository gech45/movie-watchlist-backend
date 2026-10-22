import cors from 'cors';
import 'dotenv/config';
import express from 'express';
import mysql, { type ResultSetHeader, type RowDataPacket } from 'mysql2';

const app = express();
const port = process.env.PORT ? Number(process.env.PORT) : undefined;

interface MovieRow extends RowDataPacket {
  id: number;
  title: string;
  year_of_publish: number;
  watched: number;
}

app.use(cors());
app.use(express.json());

const connection = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT),
  ssl: { rejectUnauthorized: false },
  connectTimeout: 30000,
});

connection.query('SELECT 1', (err) => {
  if (err) {
    console.error('Error connecting to MySQL:', err);
    return;
  }

  console.log('Connected to MySQL database');
});

function parseValidYear(value: unknown): number | null {
  const year = Number(value);
  const currentYear = new Date().getFullYear();
  if (!Number.isInteger(year) || year < 1888 || year > currentYear + 1) {
    return null;
  }
  return year;
}

app.get('/movies', (_req, res) => {
  const query = `
    SELECT id, title, year_of_publish, watched
    FROM movies
    WHERE is_deleted = 0
    ORDER BY id ASC
  `;

  connection.query<MovieRow[]>(query, (err, results) => {
    if (err) {
      console.error('Error fetching movies:', err);
      return res.status(500).json({ error: 'Error fetching movies' });
    }
    res.json(results);
  });
});

app.get('/movies/search', (req, res) => {
  const title = req.query.title;

  if (!title || typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ error: 'Search title is required' });
  }

  const searchTitle = `%${title.trim()}%`;
  const query = `
    SELECT id, title, year_of_publish, watched
    FROM movies
    WHERE title LIKE ?
      AND is_deleted = 0
    ORDER BY id ASC
  `;

  connection.query<MovieRow[]>(query, [searchTitle], (err, results) => {
    if (err) {
      console.error('Error searching movies:', err);
      return res.status(500).json({ error: 'Error searching movies' });
    }
    res.json(results);
  });
});

app.post('/movies', (req, res) => {
  const { title, year_of_publish } = req.body as {
    title?: unknown;
    year_of_publish?: unknown;
  };

  if (!title || typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ error: 'title is required' });
  }

  const year = parseValidYear(year_of_publish);
  if (year === null) {
    return res.status(400).json({ error: 'year_of_publish must be a valid year' });
  }

  const trimmedTitle = title.trim().slice(0, 200);
  const query = 'INSERT INTO movies (title, year_of_publish) VALUES (?, ?)';

  connection.query<ResultSetHeader>(query, [trimmedTitle, year], (err, results) => {
    if (err) {
      console.error('Error adding movie:', err);
      return res.status(500).json({ error: 'Error adding movie' });
    }
    res.status(201).json({
      id: results.insertId,
      title: trimmedTitle,
      year_of_publish: year,
      watched: 0,
    });
  });
});

app.put('/movies/:id', (req, res) => {
  const movieId = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(movieId) || movieId <= 0) {
    return res.status(400).json({ error: 'Invalid movie id' });
  }

  const { title, year_of_publish } = req.body as {
    title?: unknown;
    year_of_publish?: unknown;
  };
  if (!title || typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ error: 'title is required' });
  }

  const year = parseValidYear(year_of_publish);
  if (year === null) {
    return res.status(400).json({ error: 'year_of_publish must be a valid year' });
  }

  const trimmedTitle = title.trim().slice(0, 200);
  const query =
    'UPDATE movies SET title = ?, year_of_publish = ? WHERE id = ? AND is_deleted = 0';

  connection.query<ResultSetHeader>(
    query,
    [trimmedTitle, year, movieId],
    (err, results) => {
      if (err) {
        console.error('Error updating movie:', err);
        return res.status(500).json({ error: 'Error updating movie' });
      }
      if (results.affectedRows === 0) {
        return res.status(404).json({ error: 'Movie not found' });
      }
      res.json({ id: movieId, title: trimmedTitle, year_of_publish: year });
    }
  );
});

app.put('/movies/:id/watched', (req, res) => {
  const movieId = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(movieId) || movieId <= 0) {
    return res.status(400).json({ error: 'Invalid movie id' });
  }

  const { watched } = req.body as { watched?: unknown };
  const watchedValue = watched ? 1 : 0;
  const query = 'UPDATE movies SET watched = ? WHERE id = ? AND is_deleted = 0';

  connection.query<ResultSetHeader>(
    query,
    [watchedValue, movieId],
    (err, results) => {
      if (err) {
        console.error('Error updating watched status:', err);
        return res.status(500).json({ error: 'Error updating watched status' });
      }
      if (results.affectedRows === 0) {
        return res.status(404).json({ error: 'Movie not found' });
      }
      res.json({ id: movieId, watched: watchedValue });
    }
  );
});

app.delete('/movies/:id', (req, res) => {
  const movieId = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(movieId) || movieId <= 0) {
    return res.status(400).json({ error: 'Invalid movie id' });
  }

  const query = 'UPDATE movies SET is_deleted = 1 WHERE id = ?';

  connection.query<ResultSetHeader>(query, [movieId], (err, results) => {
    if (err) {
      console.error('Error deleting movie:', err);
      return res.status(500).json({ error: 'Error deleting movie' });
    }
    if (results.affectedRows === 0) {
      return res.status(404).json({ error: 'Movie not found' });
    }
    res.json({ message: 'Movie soft-deleted successfully' });
  });
});

app.listen(port, () => {
  console.log(`Server is running on port ${port}`);
});
