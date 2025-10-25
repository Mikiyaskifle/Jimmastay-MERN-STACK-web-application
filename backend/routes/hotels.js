const express = require('express');
const db = require('../config/database');
const auth = require('../middleware/auth');

const router = express.Router();

// Get all hotels
router.get('/', (req, res) => {
  const { search, type, minPrice, maxPrice, amenities } = req.query;
  
  let query = `
    SELECT h.*, 
           AVG(r.rating) as average_rating,
           COUNT(r.id) as total_reviews
    FROM hotels h 
    LEFT JOIN reviews r ON h.id = r.hotel_id 
    WHERE h.is_active = TRUE
  `;
  let params = [];

  if (search) {
    query += ' AND (h.name LIKE ? OR h.description LIKE ? OR h.address LIKE ?)';
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  if (type) {
    query += ' AND h.type = ?';
    params.push(type);
  }

  if (minPrice) {
    query += ' AND h.price_range_min >= ?';
    params.push(minPrice);
  }

  if (maxPrice) {
    query += ' AND h.price_range_max <= ?';
    params.push(maxPrice);
  }

  query += ' GROUP BY h.id ORDER BY average_rating DESC';

  db.query(query, params, (err, results) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ message: 'Database error' });
    }
    res.json(results);
  });
});

// Get single hotel
router.get('/:id', (req, res) => {
  const hotelId = req.params.id;

  const hotelQuery = `
    SELECT h.*, 
           AVG(r.rating) as average_rating,
           COUNT(r.id) as total_reviews
    FROM hotels h 
    LEFT JOIN reviews r ON h.id = r.hotel_id 
    WHERE h.id = ?
    GROUP BY h.id
  `;

  const reviewsQuery = `
    SELECT r.*, u.name as user_name 
    FROM reviews r 
    JOIN users u ON r.user_id = u.id 
    WHERE r.hotel_id = ? 
    ORDER BY r.created_at DESC
  `;

  db.query(hotelQuery, [hotelId], (err, hotelResults) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ message: 'Database error' });
    }

    if (hotelResults.length === 0) {
      return res.status(404).json({ message: 'Hotel not found' });
    }

    db.query(reviewsQuery, [hotelId], (err, reviewResults) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ message: 'Database error' });
      }

      res.json({
        hotel: hotelResults[0],
        reviews: reviewResults
      });
    });
  });
});

// Add new hotel (protected route)
router.post('/', auth, (req, res) => {
  const {
    name, description, type, address, latitude, longitude,
    phone, email, website, price_range_min, price_range_max, amenities
  } = req.body;

  const query = `
    INSERT INTO hotels 
    (name, description, type, address, latitude, longitude, phone, email, website, price_range_min, price_range_max, amenities, owner_id) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const amenitiesJson = amenities ? JSON.stringify(amenities) : null;

  db.query(query, [
    name, description, type, address, latitude, longitude,
    phone, email, website, price_range_min, price_range_max, amenitiesJson, req.userId
  ], (err, results) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ message: 'Database error' });
    }
    res.status(201).json({ message: 'Hotel added successfully', hotelId: results.insertId });
  });
});

module.exports = router;