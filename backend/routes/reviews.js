const express = require('express');
const db = require('../config/database');
const auth = require('../middleware/auth');
const { body, validationResult } = require('express-validator');

const router = express.Router();

// Get reviews for a hotel
router.get('/hotel/:hotelId', (req, res) => {
  const { hotelId } = req.params;
  
  const query = `
    SELECT r.*, u.name as user_name 
    FROM reviews r 
    JOIN users u ON r.user_id = u.id 
    WHERE r.hotel_id = ? 
    ORDER BY r.created_at DESC
  `;
  
  db.query(query, [hotelId], (err, results) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ message: 'Database error' });
    }
    res.json(results);
  });
});

// Create new review (protected)
router.post('/', [
  auth,
  body('hotel_id').isInt().withMessage('Valid hotel ID is required'),
  body('rating').isInt({ min: 1, max: 5 }).withMessage('Rating must be between 1-5'),
  body('review_title').notEmpty().withMessage('Review title is required'),
  body('review_text').notEmpty().withMessage('Review text is required')
], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const {
    hotel_id,
    rating,
    review_title,
    review_text,
    visit_date,
    traveler_type
  } = req.body;

  // Check if user already reviewed this hotel
  db.query(
    'SELECT * FROM reviews WHERE user_id = ? AND hotel_id = ?',
    [req.userId, hotel_id],
    (err, results) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ message: 'Database error' });
      }
      
      if (results.length > 0) {
        return res.status(400).json({ message: 'You have already reviewed this hotel' });
      }

      // Insert new review
      const query = `
        INSERT INTO reviews 
        (user_id, hotel_id, rating, review_title, review_text, visit_date, traveler_type) 
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `;
      
      db.query(query, [
        req.userId,
        hotel_id,
        rating,
        review_title,
        review_text,
        visit_date,
        traveler_type
      ], (err, results) => {
        if (err) {
          console.error(err);
          return res.status(500).json({ message: 'Database error' });
        }
        
        res.status(201).json({ 
          message: 'Review added successfully',
          reviewId: results.insertId 
        });
      });
    }
  );
});

// Delete review (protected - user's own reviews)
router.delete('/:id', auth, (req, res) => {
  const reviewId = req.params.id;
  
  db.query(
    'DELETE FROM reviews WHERE id = ? AND user_id = ?',
    [reviewId, req.userId],
    (err, results) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ message: 'Database error' });
      }
      
      if (results.affectedRows === 0) {
        return res.status(404).json({ message: 'Review not found or not authorized' });
      }
      
      res.json({ message: 'Review deleted successfully' });
    }
  );
});

module.exports = router;