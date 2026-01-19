const axios = require('axios');

// Cache for exchange rates (in production, use Redis)
const exchangeRateCache = new Map();
const CACHE_DURATION = 60 * 60 * 1000; // 1 hour

class CurrencyService {
  constructor() {
    this.baseUrl = 'https://api.exchangerate-api.com/v4/latest';
    this.supportedCurrencies = ['USD', 'EUR', 'INR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF', 'CNY', 'SGD'];
  }

  // Get exchange rate from cache or API
  async getExchangeRate(fromCurrency, toCurrency) {
    if (fromCurrency === toCurrency) {
      return 1;
    }

    const cacheKey = `${fromCurrency}_${toCurrency}`;
    const cached = exchangeRateCache.get(cacheKey);
    
    if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
      return cached.rate;
    }

    try {
      const response = await axios.get(`${this.baseUrl}/${fromCurrency}`);
      const rates = response.data.rates;
      
      if (!rates[toCurrency]) {
        throw new Error(`Currency ${toCurrency} not supported`);
      }

      const rate = rates[toCurrency];
      
      // Cache the rate
      exchangeRateCache.set(cacheKey, {
        rate,
        timestamp: Date.now()
      });

      return rate;
    } catch (error) {
      console.error('Error fetching exchange rate:', error.message);
      // Fallback to 1:1 conversion if API fails
      return 1;
    }
  }

  // Convert amount from one currency to another
  async convertAmount(amount, fromCurrency, toCurrency) {
    if (fromCurrency === toCurrency) {
      return amount;
    }

    const rate = await this.getExchangeRate(fromCurrency, toCurrency);
    return amount * rate;
  }

  // Get all supported currencies
  getSupportedCurrencies() {
    return this.supportedCurrencies;
  }

  // Get currency symbol
  getCurrencySymbol(currency) {
    const symbols = {
      'USD': '$',
      'EUR': '€',
      'INR': '₹',
      'GBP': '£',
      'CAD': 'C$',
      'AUD': 'A$',
      'JPY': '¥',
      'CHF': 'CHF',
      'CNY': '¥',
      'SGD': 'S$'
    };
    return symbols[currency] || currency;
  }

  // Format amount with currency
  formatAmount(amount, currency) {
    const symbol = this.getCurrencySymbol(currency);
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency
    }).format(amount);
  }

  // Get all exchange rates for a base currency
  async getAllRates(baseCurrency) {
    try {
      const response = await axios.get(`${this.baseUrl}/${baseCurrency}`);
      return response.data.rates;
    } catch (error) {
      console.error('Error fetching all rates:', error.message);
      return {};
    }
  }
}

module.exports = new CurrencyService();
