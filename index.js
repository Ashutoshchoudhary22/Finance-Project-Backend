const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const expenseRoutes = require('./routes/expenses');
const incomeRoutes = require('./routes/income');
const analyticsRoutes = require('./routes/analytics');
const aiRoutes = require('./routes/ai');
const notificationRoutes = require('./routes/notifications');
const currencyRoutes = require('./routes/currency');
const Expense = require('./models/Expense');
const Income = require('./models/Income');

const errorHandler = require('./middleware/errorHandler');
const { protect } = require('./middleware/auth');

const app = express();

// Trust proxy for rate limiting (needed for X-Forwarded-For headers)
app.set('trust proxy', 1);

// Security middleware
app.use(helmet());
app.use(compression());

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100 // limit each IP to 100 requests per windowMs
});
app.use('/api/', limiter);

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// CORS configuration
app.use(cors({
  origin: process.env.NODE_ENV === 'production' 
    ? ['https://your-frontend-domain.com'] 
    : ['http://localhost:3000'],
  credentials: true
}));

// Database connection
mongoose.connect(process.env.MONGODB_URI || process.env.MONGODB_URI_PROD, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
.then(() => console.log('MongoDB connected successfully'))
.catch(err => console.error('MongoDB connection error:', err));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', protect, userRoutes);
app.use('/api/expenses', protect, expenseRoutes);
app.use('/api/income', protect, incomeRoutes);
app.use('/api/analytics', protect, analyticsRoutes);
app.use('/api/ai', protect, aiRoutes);
app.use('/api/notifications', protect, notificationRoutes);
app.use('/api/currency', currencyRoutes); // Currency routes don't require auth

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    message: 'Smart Finance Tracker API is running',
    timestamp: new Date().toISOString()
  });
});

// Test expenses endpoint (for debugging)
app.get('/api/test/expenses', protect, async (req, res) => {
  try {
    const expenses = await Expense.find({ user: req.user.id }).limit(5);
    res.json({
      success: true,
      message: 'Test endpoint working',
      user: req.user.id,
      expensesCount: expenses.length,
      expenses: expenses
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Test endpoint error',
      error: error.message
    });
  }
});

// Test income endpoint (for debugging)
app.get('/api/test/income', protect, async (req, res) => {
  try {
    const income = await Income.find({ user: req.user.id }).limit(5);
    res.json({
      success: true,
      message: 'Test endpoint working',
      user: req.user.id,
      incomeCount: income.length,
      income: income
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Test endpoint error',
      error: error.message
    });
  }
});

// Test analytics endpoint (for debugging)
app.get('/api/test/analytics', protect, async (req, res) => {
  try {
    const expenseCount = await Expense.countDocuments({ user: req.user.id });
    const incomeCount = await Income.countDocuments({ user: req.user.id });
    
    // Get sample analytics data
    const expenseAnalytics = await Expense.aggregate([
      { $match: { user: req.user.id } },
      { $group: { _id: '$category', total: { $sum: '$amount' }, count: { $sum: 1 } } },
      { $limit: 3 }
    ]);
    
    const incomeAnalytics = await Income.aggregate([
      { $match: { user: req.user.id } },
      { $group: { _id: '$source', total: { $sum: '$amount' }, count: { $sum: 1 } } },
      { $limit: 3 }
    ]);
    
    res.json({
      success: true,
      message: 'Analytics test endpoint working',
      user: req.user.id,
      expenseCount,
      incomeCount,
      expenseAnalytics,
      incomeAnalytics
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Analytics test endpoint error',
      error: error.message
    });
  }
});

// Test dashboard endpoint (for debugging)
app.get('/api/test/dashboard', protect, async (req, res) => {
  try {
    const expenseCount = await Expense.countDocuments({ user: req.user.id });
    const incomeCount = await Income.countDocuments({ user: req.user.id });
    
    // Get sample dashboard data
    const totalExpenses = await Expense.aggregate([
      { $match: { user: req.user.id } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    
    const totalIncome = await Income.aggregate([
      { $match: { user: req.user.id } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    
    const expenses = totalExpenses[0]?.total || 0;
    const income = totalIncome[0]?.total || 0;
    const savings = income - expenses;
    
    res.json({
      success: true,
      message: 'Dashboard test endpoint working',
      user: req.user.id,
      expenseCount,
      incomeCount,
      summary: {
        totalExpenses: expenses,
        totalIncome: income,
        savings,
        savingsRate: income > 0 ? (savings / income) * 100 : 0
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Dashboard test endpoint error',
      error: error.message
    });
  }
});

// Error handling middleware
app.use(errorHandler);

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
});
