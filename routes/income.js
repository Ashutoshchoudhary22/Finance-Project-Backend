const express = require('express');
const { body, validationResult } = require('express-validator');
const Income = require('../models/Income');
const { protect } = require('../middleware/auth');
const currencyService = require('../services/currencyService');

const router = express.Router();

// @desc    Get all income for user
// @route   GET /api/income
// @access  Private
router.get('/', protect, async (req, res) => {
  console.log('GET /income called by user:', req.user.id);
  console.log('Query params:', req.query);
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 10;
    const startIndex = (page - 1) * limit;
    const endIndex = page * limit;
    const total = await Income.countDocuments({ user: req.user.id });

    // Build query
    let query = { user: req.user.id };

    // Filter by source
    if (req.query.source) {
      query.source = req.query.source;
    }

    // Filter by date range
    if (req.query.startDate && req.query.endDate) {
      query.date = {
        $gte: new Date(req.query.startDate),
        $lte: new Date(req.query.endDate)
      };
    }

    // Search by title or description
    if (req.query.search) {
      query.$or = [
        { title: { $regex: req.query.search, $options: 'i' } },
        { description: { $regex: req.query.search, $options: 'i' } }
      ];
    }

    const income = await Income.find(query)
      .sort({ date: -1 })
      .limit(limit)
      .skip(startIndex);

    console.log('Found income:', income.length);

    // Pagination result
    const pagination = {};

    if (endIndex < total) {
      pagination.next = {
        page: page + 1,
        limit
      };
    }

    if (startIndex > 0) {
      pagination.prev = {
        page: page - 1,
        limit
      };
    }

    const response = {
      success: true,
      count: income.length,
      pagination,
      data: income
    };

    console.log('Sending response:', response);
    res.json(response);
  } catch (error) {
    console.error('Get income error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

// @desc    Create new income
// @route   POST /api/income
// @access  Private
router.post('/', [
  protect,
  body('title').trim().isLength({ min: 1, max: 100 }).withMessage('Title is required and must be less than 100 characters'),
  body('amount').isFloat({ min: 0 }).withMessage('Amount must be a positive number'),
  body('source').isIn([
    'Salary',
    'Freelance',
    'Business',
    'Investment',
    'Rental',
    'Gift',
    'Bonus',
    'Commission',
    'Other'
  ]).withMessage('Please provide a valid source'),
  body('currency').optional().isIn(currencyService.getSupportedCurrencies()).withMessage('Please provide a valid currency'),
  body('date').optional().isISO8601().withMessage('Please provide a valid date')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        success: false, 
        errors: errors.array() 
      });
    }

    const { amount, currency = 'USD', originalAmount, originalCurrency } = req.body;
    const userCurrency = req.user.currency || 'USD';

    let finalAmount = amount;
    let exchangeRate = 1;
    let finalOriginalAmount = originalAmount;
    let finalOriginalCurrency = originalCurrency;

    // If currency is different from user's preferred currency, convert it
    if (currency !== userCurrency) {
      exchangeRate = await currencyService.getExchangeRate(currency, userCurrency);
      finalAmount = amount * exchangeRate;
      finalOriginalAmount = amount;
      finalOriginalCurrency = currency;
    }

    const incomeData = {
      ...req.body,
      amount: finalAmount,
      currency: userCurrency,
      originalAmount: finalOriginalAmount,
      originalCurrency: finalOriginalCurrency,
      exchangeRate,
      user: req.user.id
    };

    console.log('Creating income with data:', incomeData);

    const income = await Income.create(incomeData);

    console.log('Income created successfully:', income);

    res.status(201).json({
      success: true,
      data: income
    });
  } catch (error) {
    console.error('Create income error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

// @desc    Update income
// @route   PUT /api/income/:id
// @access  Private
router.put('/:id', [
  protect,
  body('title').optional().trim().isLength({ min: 1, max: 100 }).withMessage('Title must be less than 100 characters'),
  body('amount').optional().isFloat({ min: 0 }).withMessage('Amount must be a positive number'),
  body('source').optional().isIn([
    'Salary',
    'Freelance',
    'Business',
    'Investment',
    'Rental',
    'Gift',
    'Bonus',
    'Commission',
    'Other'
  ]).withMessage('Please provide a valid source')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        success: false, 
        errors: errors.array() 
      });
    }

    let income = await Income.findById(req.params.id);

    if (!income) {
      return res.status(404).json({ 
        success: false, 
        message: 'Income not found' 
      });
    }

    // Make sure user owns income
    if (income.user.toString() !== req.user.id) {
      return res.status(401).json({ 
        success: false, 
        message: 'User not authorized' 
      });
    }

    income = await Income.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true
    });

    res.json({
      success: true,
      data: income
    });
  } catch (error) {
    console.error('Update income error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

// @desc    Delete income
// @route   DELETE /api/income/:id
// @access  Private
router.delete('/:id', protect, async (req, res) => {
  try {
    const income = await Income.findById(req.params.id);

    if (!income) {
      return res.status(404).json({ 
        success: false, 
        message: 'Income not found' 
      });
    }

    // Make sure user owns income
    if (income.user.toString() !== req.user.id) {
      return res.status(401).json({ 
        success: false, 
        message: 'User not authorized' 
      });
    }

    await income.deleteOne();

    res.json({
      success: true,
      data: {}
    });
  } catch (error) {
    console.error('Delete income error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

module.exports = router;
