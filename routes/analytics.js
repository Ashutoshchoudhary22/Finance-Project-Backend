const express = require('express');
const moment = require('moment');
const Expense = require('../models/Expense');
const Income = require('../models/Income');
const Budget = require('../models/Budget');
const { protect } = require('../middleware/auth');
const currencyService = require('../services/currencyService');

const router = express.Router();

// @desc    Test analytics endpoint
// @route   GET /api/analytics/test
// @access  Private
router.get('/test', protect, async (req, res) => {
  console.log('GET /analytics/test called by user:', req.user.id);
  try {
    res.json({
      success: true,
      message: 'Analytics routes are working',
      user: req.user.id,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Analytics test error:', error);
    res.status(500).json({
      success: false,
      message: 'Analytics test failed',
      error: error.message
    });
  }
});

// @desc    Get dashboard analytics
// @route   GET /api/analytics/dashboard
// @access  Private
router.get('/dashboard', protect, async (req, res) => {
  console.log('GET /analytics/dashboard called by user:', req.user.id);
  console.log('Query params:', req.query);
  try {
    const { period = 'month' } = req.query;
    const userId = req.user.id;

    // Calculate date range
    const now = moment();
    let startDate, endDate;

    switch (period) {
      case 'week':
        startDate = moment().startOf('week');
        endDate = moment().endOf('week');
        break;
      case 'month':
        startDate = moment().startOf('month');
        endDate = moment().endOf('month');
        break;
      case 'year':
        startDate = moment().startOf('year');
        endDate = moment().endOf('year');
        break;
      default:
        startDate = moment().startOf('month');
        endDate = moment().endOf('month');
    }

    // Get expenses by category
    const expensesByCategory = await Expense.aggregate([
      {
        $match: {
          user: userId,
          date: { $gte: startDate.toDate(), $lte: endDate.toDate() }
        }
      },
      {
        $group: {
          _id: '$category',
          total: { $sum: '$amount' },
          count: { $sum: 1 }
        }
      },
      { $sort: { total: -1 } }
    ]);

    // Get total expenses and income
    const totalExpenses = await Expense.aggregate([
      {
        $match: {
          user: userId,
          date: { $gte: startDate.toDate(), $lte: endDate.toDate() }
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$amount' }
        }
      }
    ]);

    const totalIncome = await Income.aggregate([
      {
        $match: {
          user: userId,
          date: { $gte: startDate.toDate(), $lte: endDate.toDate() }
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$amount' }
        }
      }
    ]);

    // Get recent transactions
    const recentExpenses = await Expense.find({ user: userId })
      .sort({ date: -1 })
      .limit(5);

    const recentIncome = await Income.find({ user: userId })
      .sort({ date: -1 })
      .limit(5);

    // Get monthly trend (last 6 months)
    const monthlyTrend = await Expense.aggregate([
      {
        $match: {
          user: userId,
          date: { $gte: moment().subtract(6, 'months').startOf('month').toDate() }
        }
      },
      {
        $group: {
          _id: {
            year: { $year: '$date' },
            month: { $month: '$date' }
          },
          total: { $sum: '$amount' }
        }
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } }
    ]);

    // Calculate savings
    const expenses = totalExpenses[0]?.total || 0;
    const income = totalIncome[0]?.total || 0;
    const savings = income - expenses;
    const savingsRate = income > 0 ? (savings / income) * 100 : 0;

    // Get user's preferred currency
    const userCurrency = req.user.currency || 'USD';
    const currencySymbol = currencyService.getCurrencySymbol(userCurrency);

    const response = {
      success: true,
      data: {
        period,
        currency: {
          code: userCurrency,
          symbol: currencySymbol
        },
        summary: {
          totalExpenses: expenses,
          totalIncome: income,
          savings,
          savingsRate: Math.round(savingsRate * 100) / 100
        },
        expensesByCategory,
        recentTransactions: {
          expenses: recentExpenses,
          income: recentIncome
        },
        monthlyTrend: monthlyTrend.map(item => ({
          month: `${item._id.year}-${item._id.month.toString().padStart(2, '0')}`,
          total: item.total
        }))
      }
    };

    console.log('Dashboard analytics result:', response);
    res.json(response);
  } catch (error) {
    console.error('Dashboard analytics error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

// @desc    Get expense analytics
// @route   GET /api/analytics/expenses
// @access  Private
router.get('/expenses', protect, async (req, res) => {
  console.log('GET /analytics/expenses called by user:', req.user.id);
  console.log('Query params:', req.query);
  console.log('User object:', req.user);
  try {
    const { startDate, endDate, groupBy = 'category' } = req.query;
    const userId = req.user.id;

    let dateFilter = {};
    if (startDate && endDate) {
      dateFilter = {
        date: { $gte: new Date(startDate), $lte: new Date(endDate) }
      };
    }

    let groupField;
    switch (groupBy) {
      case 'category':
        groupField = '$category';
        break;
      case 'paymentMethod':
        groupField = '$paymentMethod';
        break;
      case 'month':
        groupField = {
          year: { $year: '$date' },
          month: { $month: '$date' }
        };
        break;
      default:
        groupField = '$category';
    }

    const analytics = await Expense.aggregate([
      {
        $match: {
          user: userId,
          ...dateFilter
        }
      },
      {
        $group: {
          _id: groupField,
          total: { $sum: '$amount' },
          count: { $sum: 1 },
          average: { $avg: '$amount' }
        }
      },
      { $sort: { total: -1 } }
    ]);

    console.log('Expense analytics result:', analytics);

    const response = {
      success: true,
      data: analytics
    };

    console.log('Sending expense analytics response:', response);
    res.json(response);
  } catch (error) {
    console.error('Expense analytics error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

// @desc    Get income analytics
// @route   GET /api/analytics/income
// @access  Private
router.get('/income', protect, async (req, res) => {
  console.log('GET /analytics/income called by user:', req.user.id);
  console.log('Query params:', req.query);
  console.log('User object:', req.user);
  try {
    const { startDate, endDate, groupBy = 'source' } = req.query;
    const userId = req.user.id;

    let dateFilter = {};
    if (startDate && endDate) {
      dateFilter = {
        date: { $gte: new Date(startDate), $lte: new Date(endDate) }
      };
    }

    let groupField;
    switch (groupBy) {
      case 'source':
        groupField = '$source';
        break;
      case 'month':
        groupField = {
          year: { $year: '$date' },
          month: { $month: '$date' }
        };
        break;
      default:
        groupField = '$source';
    }

    const analytics = await Income.aggregate([
      {
        $match: {
          user: userId,
          ...dateFilter
        }
      },
      {
        $group: {
          _id: groupField,
          total: { $sum: '$amount' },
          count: { $sum: 1 },
          average: { $avg: '$amount' }
        }
      },
      { $sort: { total: -1 } }
    ]);

    console.log('Income analytics result:', analytics);

    const response = {
      success: true,
      data: analytics
    };

    console.log('Sending income analytics response:', response);
    res.json(response);
  } catch (error) {
    console.error('Income analytics error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

// @desc    Get budget vs actual
// @route   GET /api/analytics/budget
// @access  Private
router.get('/budget', protect, async (req, res) => {
  try {
    const { month } = req.query;
    const userId = req.user.id;
    
    const currentMonth = month || moment().format('YYYY-MM');
    
    // Get current month's budget
    const budget = await Budget.findOne({
      user: userId,
      month: currentMonth,
      isActive: true
    });

    if (!budget) {
      return res.json({
        success: true,
        data: {
          budget: null,
          message: 'No budget set for this month'
        }
      });
    }

    // Get actual expenses for the month
    const startDate = moment(currentMonth).startOf('month');
    const endDate = moment(currentMonth).endOf('month');

    const actualExpenses = await Expense.aggregate([
      {
        $match: {
          user: userId,
          date: { $gte: startDate.toDate(), $lte: endDate.toDate() }
        }
      },
      {
        $group: {
          _id: '$category',
          total: { $sum: '$amount' }
        }
      }
    ]);

    // Merge budget with actual expenses
    const budgetAnalysis = budget.categories.map(cat => {
      const actual = actualExpenses.find(exp => exp._id === cat.category);
      const actualAmount = actual ? actual.total : 0;
      const variance = cat.budget - actualAmount;
      const variancePercentage = cat.budget > 0 ? (variance / cat.budget) * 100 : 0;

      return {
        category: cat.category,
        budget: cat.budget,
        actual: actualAmount,
        variance,
        variancePercentage: Math.round(variancePercentage * 100) / 100,
        remaining: cat.budget - actualAmount,
        percentageUsed: cat.budget > 0 ? (actualAmount / cat.budget) * 100 : 0
      };
    });

    res.json({
      success: true,
      data: {
        month: currentMonth,
        totalBudget: budget.totalBudget,
        totalSpent: budget.totalSpent,
        totalRemaining: budget.totalRemaining,
        totalPercentageUsed: budget.totalPercentageUsed,
        categories: budgetAnalysis
      }
    });
  } catch (error) {
    console.error('Budget analytics error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

module.exports = router;
