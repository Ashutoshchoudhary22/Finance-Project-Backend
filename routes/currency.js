const express = require('express');
const { body, validationResult } = require('express-validator');
const currencyService = require('../services/currencyService');
const { protect } = require('../middleware/auth');

const router = express.Router();

// Note: Currency routes don't require authentication for basic functionality
// but can be protected if needed for user-specific features

// @route   GET /api/currency/test
// @desc    Test currency service
// @access  Public
router.get('/test', async (req, res) => {
  try {
    console.log('Currency test endpoint called');
    
    // Test basic currency service functions
    const supportedCurrencies = currencyService.getSupportedCurrencies();
    const usdSymbol = currencyService.getCurrencySymbol('USD');
    const testRate = await currencyService.getExchangeRate('USD', 'EUR');
    
    res.json({
      success: true,
      message: 'Currency service is working',
      data: {
        supportedCurrencies,
        usdSymbol,
        testRate,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('Currency test error:', error);
    res.status(500).json({
      success: false,
      message: 'Currency service test failed',
      error: error.message
    });
  }
});

// @route   GET /api/currency/rates
// but can be protected if needed for user-specific features

// @route   GET /api/currency/rates
// @desc    Get all exchange rates for a base currency
// @access  Private
router.get('/rates', async (req, res) => {
  console.log('GET /currency/rates called with query:', req.query);
  try {
    const { base = 'USD' } = req.query;
    console.log('Fetching rates for base currency:', base);
    
    const rates = await currencyService.getAllRates(base);
    console.log('Rates fetched successfully:', Object.keys(rates).length, 'currencies');
    
    const response = {
      success: true,
      data: {
        base,
        rates,
        timestamp: new Date().toISOString()
      }
    };
    
    console.log('Sending currency rates response');
    res.json(response);
  } catch (error) {
    console.error('Error fetching exchange rates:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch exchange rates',
      error: error.message
    });
  }
});

// @route   GET /api/currency/convert
// @desc    Convert amount from one currency to another
// @access  Private
router.get('/convert', [
  body('amount').isNumeric().withMessage('Amount must be a number'),
  body('from').isIn(currencyService.getSupportedCurrencies()).withMessage('Invalid from currency'),
  body('to').isIn(currencyService.getSupportedCurrencies()).withMessage('Invalid to currency')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        errors: errors.array()
      });
    }

    const { amount, from, to } = req.query;
    const convertedAmount = await currencyService.convertAmount(
      parseFloat(amount),
      from,
      to
    );

    const rate = await currencyService.getExchangeRate(from, to);

    res.json({
      success: true,
      data: {
        originalAmount: parseFloat(amount),
        originalCurrency: from,
        convertedAmount,
        targetCurrency: to,
        exchangeRate: rate,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('Error converting currency:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to convert currency'
    });
  }
});

// @route   GET /api/currency/supported
// @desc    Get list of supported currencies
// @access  Private
router.get('/supported', (req, res) => {
  try {
    const currencies = currencyService.getSupportedCurrencies();
    const currencyList = currencies.map(currency => ({
      code: currency,
      symbol: currencyService.getCurrencySymbol(currency),
      name: getCurrencyName(currency)
    }));

    res.json({
      success: true,
      data: currencyList
    });
  } catch (error) {
    console.error('Error fetching supported currencies:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch supported currencies'
    });
  }
});

// @route   GET /api/currency/rate/:from/:to
// @desc    Get specific exchange rate between two currencies
// @access  Private
router.get('/rate/:from/:to', async (req, res) => {
  try {
    const { from, to } = req.params;
    
    if (!currencyService.getSupportedCurrencies().includes(from) || 
        !currencyService.getSupportedCurrencies().includes(to)) {
      return res.status(400).json({
        success: false,
        message: 'Unsupported currency'
      });
    }

    const rate = await currencyService.getExchangeRate(from, to);

    res.json({
      success: true,
      data: {
        from,
        to,
        rate,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('Error fetching exchange rate:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch exchange rate'
    });
  }
});

// Helper function to get currency names
function getCurrencyName(code) {
  const names = {
    'USD': 'US Dollar',
    'EUR': 'Euro',
    'INR': 'Indian Rupee',
    'GBP': 'British Pound',
    'CAD': 'Canadian Dollar',
    'AUD': 'Australian Dollar',
    'JPY': 'Japanese Yen',
    'CHF': 'Swiss Franc',
    'CNY': 'Chinese Yuan',
    'SGD': 'Singapore Dollar'
  };
  return names[code] || code;
}

module.exports = router;
