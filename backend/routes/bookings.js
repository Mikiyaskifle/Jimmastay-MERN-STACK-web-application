const express = require('express');
const db = require('../config/database');
const auth = require('../middleware/auth');
const { body, validationResult } = require('express-validator');

const router = express.Router();

// Create booking (protected)
router.post('/', [
  auth,
  body('hotel_id').isInt().withMessage('Valid hotel ID is required'),
  body('check_in').isDate().withMessage('Valid check-in date is required'),
  body('check_out').isDate().withMessage('Valid check-out date is required'),
  body('guests').isInt({ min: 1 }).withMessage('At least 1 guest is required')
], (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { hotel_id, check_in, check_out, guests, total_price } = req.body;

  // Calculate total price if not provided
  const calculateTotalPrice = async () => {
    if (total_price) return total_price;
    
    return new Promise((resolve, reject) => {
      db.query(
        'SELECT price_range_min, price_range_max FROM hotels WHERE id = ?',
        [hotel_id],
        (err, results) => {
          if (err) reject(err);
          const hotel = results[0];
          const nights = Math.ceil((new Date(check_out) - new Date(check_in)) / (1000 * 60 * 60 * 24));
          const avgPrice = (hotel.price_range_min + hotel.price_range_max) / 2;
          resolve(avgPrice * nights);
        }
      );
    });
  };

  calculateTotalPrice()
    .then(calculatedPrice => {
      const query = `
        INSERT INTO bookings 
        (user_id, hotel_id, check_in, check_out, guests, total_price) 
        VALUES (?, ?, ?, ?, ?, ?)
      `;
      
      db.query(query, [
        req.userId,
        hotel_id,
        check_in,
        check_out,
        guests,
        calculatedPrice
      ], (err, results) => {
        if (err) {
          console.error(err);
          return res.status(500).json({ message: 'Database error' });
        }
        
        res.status(201).json({ 
          message: 'Booking created successfully',
          bookingId: results.insertId,
          totalPrice: calculatedPrice
        });
      });
    })
    .catch(err => {
      console.error(err);
      res.status(500).json({ message: 'Error calculating price' });
    });
});

// Get user's bookings (protected)
router.get('/user', auth, (req, res) => {
  const query = `
    SELECT b.*, h.name as hotel_name, h.address as hotel_address, h.images as hotel_images
    FROM bookings b
    JOIN hotels h ON b.hotel_id = h.id
    WHERE b.user_id = ?
    ORDER BY b.created_at DESC
  `;
  
  db.query(query, [req.userId], (err, results) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ message: 'Database error' });
    }
    res.json(results);
  });
});

// Update booking status (protected - hotel owners or admin)
router.put('/:id/status', auth, (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  
  const validStatuses = ['pending', 'confirmed', 'cancelled', 'completed'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ message: 'Invalid status' });
  }

  // Check if user is hotel owner or admin
  const checkQuery = `
    SELECT h.owner_id 
    FROM bookings b 
    JOIN hotels h ON b.hotel_id = h.id 
    WHERE b.id = ?
  `;
  
  db.query(checkQuery, [id], (err, results) => {
    if (err) {
      console.error(err);
      return res.status(500).json({ message: 'Database error' });
    }
    
    if (results.length === 0) {
      return res.status(404).json({ message: 'Booking not found' });
    }
    
    const hotelOwnerId = results[0].owner_id;
    
    // Check if user is hotel owner, admin, or the booking owner
    db.query(
      'SELECT user_type FROM users WHERE id = ?',
      [req.userId],
      (err, userResults) => {
        if (err) {
          console.error(err);
          return res.status(500).json({ message: 'Database error' });
        }
        
        const userType = userResults[0].user_type;
        const isAuthorized = userType === 'admin' || 
                           hotelOwnerId === req.userId || 
                           (await isBookingOwner(id, req.userId));
        
        if (!isAuthorized) {
          return res.status(403).json({ message: 'Not authorized' });
        }
        
        // Update booking status
        db.query(
          'UPDATE bookings SET status = ? WHERE id = ?',
          [status, id],
          (err, updateResults) => {
            if (err) {
              console.error(err);
              return res.status(500).json({ message: 'Database error' });
            }
            
            res.json({ message: 'Booking status updated successfully' });
          }
        );
      }
    );
  });
});

// Helper function to check if user is booking owner
function isBookingOwner(bookingId, userId) {
  return new Promise((resolve, reject) => {
    db.query(
      'SELECT user_id FROM bookings WHERE id = ?',
      [bookingId],
      (err, results) => {
        if (err) reject(err);
        resolve(results.length > 0 && results[0].user_id === userId);
      }
    );
  });
}

module.exports = router;