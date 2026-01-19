const express = require('express');
const moment = require('moment');
const Expense = require('../models/Expense');
const Income = require('../models/Income');
const Budget = require('../models/Budget');
const { protect } = require('../middleware/auth');

const router = express.Router();

// @desc    Get AI insights
// @route   GET /api/ai/insights
// @access  Private
router.get('/insights', protect, async (req, res) => {
  try {
    const userId = req.user.id;
    const currentMonth = moment().format('YYYY-MM');
    const lastMonth = moment().subtract(1, 'month').format('YYYY-MM');

    // Get current month expenses
    const currentMonthExpenses = await Expense.aggregate([
      {
        $match: {
          user: userId,
          date: {
            $gte: moment().startOf('month').toDate(),
            $lte: moment().endOf('month').toDate()
          }
        }
      },
      {
        $group: {
          _id: '$category',
          total: { $sum: '$amount' },
          count: { $sum: 1 }
        }
      }
    ]);

    // Get last month expenses for comparison
    const lastMonthExpenses = await Expense.aggregate([
      {
        $match: {
          user: userId,
          date: {
            $gte: moment().subtract(1, 'month').startOf('month').toDate(),
            $lte: moment().subtract(1, 'month').endOf('month').toDate()
          }
        }
      },
      {
        $group: {
          _id: '$category',
          total: { $sum: '$amount' },
          count: { $sum: 1 }
        }
      }
    ]);

    // Get budget for current month
    const budget = await Budget.findOne({
      user: userId,
      month: currentMonth,
      isActive: true
    });

    // Generate insights
    const insights = [];

    // Compare with last month
    currentMonthExpenses.forEach(current => {
      const lastMonth = lastMonthExpenses.find(lm => lm._id === current._id);
      if (lastMonth) {
        const change = ((current.total - lastMonth.total) / lastMonth.total) * 100;
        if (change > 20) {
          insights.push({
            type: 'spending_increase',
            category: current._id,
            message: `Your spending on ${current._id} has increased by ${Math.round(change)}% compared to last month.`,
            severity: change > 50 ? 'high' : 'medium',
            data: {
              current: current.total,
              previous: lastMonth.total,
              change: Math.round(change)
            }
          });
        } else if (change < -20) {
          insights.push({
            type: 'spending_decrease',
            category: current._id,
            message: `Great job! Your spending on ${current._id} has decreased by ${Math.round(Math.abs(change))}% compared to last month.`,
            severity: 'positive',
            data: {
              current: current.total,
              previous: lastMonth.total,
              change: Math.round(change)
            }
          });
        }
      }
    });

    // Budget alerts
    if (budget) {
      budget.categories.forEach(cat => {
        const percentageUsed = (cat.spent / cat.budget) * 100;
        if (percentageUsed > 80) {
          insights.push({
            type: 'budget_alert',
            category: cat.category,
            message: `You've used ${Math.round(percentageUsed)}% of your ${cat.category} budget.`,
            severity: percentageUsed > 90 ? 'high' : 'medium',
            data: {
              budget: cat.budget,
              spent: cat.spent,
              remaining: cat.budget - cat.spent,
              percentageUsed: Math.round(percentageUsed)
            }
          });
        }
      });
    }

    // Spending patterns
    const totalCurrentSpending = currentMonthExpenses.reduce((sum, cat) => sum + cat.total, 0);
    const avgTransactionSize = totalCurrentSpending / currentMonthExpenses.reduce((sum, cat) => sum + cat.count, 0);

    if (avgTransactionSize > 100) {
      insights.push({
        type: 'high_transaction_size',
        message: `Your average transaction size is $${Math.round(avgTransactionSize)}. Consider if these larger purchases are necessary.`,
        severity: 'medium',
        data: {
          averageTransactionSize: Math.round(avgTransactionSize)
        }
      });
    }

    // Savings opportunity
    const topSpendingCategory = currentMonthExpenses[0];
    if (topSpendingCategory && topSpendingCategory.total > totalCurrentSpending * 0.3) {
      insights.push({
        type: 'savings_opportunity',
        category: topSpendingCategory._id,
        message: `${topSpendingCategory._id} accounts for ${Math.round((topSpendingCategory.total / totalCurrentSpending) * 100)}% of your spending. Consider ways to reduce this category.`,
        severity: 'medium',
        data: {
          category: topSpendingCategory._id,
          amount: topSpendingCategory.total,
          percentage: Math.round((topSpendingCategory.total / totalCurrentSpending) * 100)
        }
      });
    }

    res.json({
      success: true,
      data: {
        insights,
        summary: {
          totalInsights: insights.length,
          highPriority: insights.filter(i => i.severity === 'high').length,
          mediumPriority: insights.filter(i => i.severity === 'medium').length,
          positive: insights.filter(i => i.severity === 'positive').length
        }
      }
    });
  } catch (error) {
    console.error('AI insights error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

// @desc    Get spending predictions
// @route   GET /api/ai/predictions
// @access  Private
router.get('/predictions', protect, async (req, res) => {
  try {
    const userId = req.user.id;

    // Get historical data (last 6 months)
    const historicalData = await Expense.aggregate([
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
            month: { $month: '$date' },
            category: '$category'
          },
          total: { $sum: '$amount' }
        }
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } }
    ]);

    // Simple linear regression for predictions
    const predictions = {};
    const categories = [...new Set(historicalData.map(item => item._id.category))];

    categories.forEach(category => {
      const categoryData = historicalData.filter(item => item._id.category === category);
      if (categoryData.length >= 2) {
        // Simple trend calculation
        const sortedData = categoryData.sort((a, b) => 
          (a._id.year * 12 + a._id.month) - (b._id.year * 12 + b._id.month)
        );

        const recentMonths = sortedData.slice(-3); // Last 3 months
        const avgRecent = recentMonths.reduce((sum, item) => sum + item.total, 0) / recentMonths.length;

        // Predict next month (simple average of recent months)
        predictions[category] = {
          predicted: Math.round(avgRecent),
          trend: recentMonths.length > 1 ? 
            (recentMonths[recentMonths.length - 1].total - recentMonths[0].total) / (recentMonths.length - 1) : 0,
          confidence: Math.min(0.9, recentMonths.length / 6) // Higher confidence with more data
        };
      }
    });

    // Overall spending prediction
    const monthlyTotals = await Expense.aggregate([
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

    const recentMonths = monthlyTotals.slice(-3);
    const avgMonthlySpending = recentMonths.reduce((sum, month) => sum + month.total, 0) / recentMonths.length;

    res.json({
      success: true,
      data: {
        categoryPredictions: predictions,
        overallPrediction: {
          predictedMonthlySpending: Math.round(avgMonthlySpending),
          trend: recentMonths.length > 1 ? 
            (recentMonths[recentMonths.length - 1].total - recentMonths[0].total) / (recentMonths.length - 1) : 0
        },
        nextMonth: moment().add(1, 'month').format('YYYY-MM')
      }
    });
  } catch (error) {
    console.error('AI predictions error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

// @desc    Get anomaly detection
// @route   GET /api/ai/anomalies
// @access  Private
router.get('/anomalies', protect, async (req, res) => {
  try {
    const userId = req.user.id;

    // Get recent expenses (last 30 days)
    const recentExpenses = await Expense.find({
      user: userId,
      date: { $gte: moment().subtract(30, 'days').toDate() }
    }).sort({ date: -1 });

    // Calculate average and standard deviation
    const amounts = recentExpenses.map(exp => exp.amount);
    const avg = amounts.reduce((sum, amount) => sum + amount, 0) / amounts.length;
    const variance = amounts.reduce((sum, amount) => sum + Math.pow(amount - avg, 2), 0) / amounts.length;
    const stdDev = Math.sqrt(variance);

    // Detect anomalies (expenses > 2 standard deviations from mean)
    const anomalies = recentExpenses.filter(expense => {
      const zScore = Math.abs(expense.amount - avg) / stdDev;
      return zScore > 2;
    });

    const anomaliesWithDetails = anomalies.map(expense => {
      const zScore = Math.abs(expense.amount - avg) / stdDev;
      return {
        ...expense.toObject(),
        zScore: Math.round(zScore * 100) / 100,
        deviation: expense.amount - avg,
        severity: zScore > 3 ? 'high' : 'medium'
      };
    });

    res.json({
      success: true,
      data: {
        anomalies: anomaliesWithDetails,
        statistics: {
          averageAmount: Math.round(avg * 100) / 100,
          standardDeviation: Math.round(stdDev * 100) / 100,
          totalTransactions: amounts.length,
          anomalyCount: anomalies.length
        }
      }
    });
  } catch (error) {
    console.error('AI anomalies error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Server error' 
    });
  }
});

module.exports = router;
