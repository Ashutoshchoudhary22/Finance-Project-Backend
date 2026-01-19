const mongoose = require('mongoose');

const budgetSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  month: {
    type: String,
    required: true,
    format: 'YYYY-MM'
  },
  categories: [{
    category: {
      type: String,
      required: true,
      enum: [
        'Food & Dining',
        'Transportation',
        'Shopping',
        'Entertainment',
        'Healthcare',
        'Education',
        'Housing',
        'Utilities',
        'Insurance',
        'Travel',
        'Gifts',
        'Subscriptions',
        'Other'
      ]
    },
    budget: {
      type: Number,
      required: true,
      min: [0, 'Budget cannot be negative']
    },
    spent: {
      type: Number,
      default: 0,
      min: [0, 'Spent cannot be negative']
    },
    remaining: {
      type: Number,
      default: function() {
        return this.budget - this.spent;
      }
    },
    percentageUsed: {
      type: Number,
      default: function() {
        return this.budget > 0 ? (this.spent / this.budget) * 100 : 0;
      }
    }
  }],
  totalBudget: {
    type: Number,
    required: true,
    min: [0, 'Total budget cannot be negative']
  },
  totalSpent: {
    type: Number,
    default: 0,
    min: [0, 'Total spent cannot be negative']
  },
  totalRemaining: {
    type: Number,
    default: function() {
      return this.totalBudget - this.totalSpent;
    }
  },
  totalPercentageUsed: {
    type: Number,
    default: function() {
      return this.totalBudget > 0 ? (this.totalSpent / this.totalBudget) * 100 : 0;
    }
  },
  isActive: {
    type: Boolean,
    default: true
  },
  notes: {
    type: String,
    trim: true,
    maxlength: [500, 'Notes cannot be more than 500 characters']
  }
}, {
  timestamps: true
});

// Index for better query performance
budgetSchema.index({ user: 1, month: -1 });
budgetSchema.index({ user: 1, isActive: 1 });

// Pre-save middleware to calculate totals
budgetSchema.pre('save', function(next) {
  // Calculate total spent from categories
  this.totalSpent = this.categories.reduce((sum, cat) => sum + cat.spent, 0);
  
  // Update remaining and percentage for each category
  this.categories.forEach(cat => {
    cat.remaining = cat.budget - cat.spent;
    cat.percentageUsed = cat.budget > 0 ? (cat.spent / cat.budget) * 100 : 0;
  });
  
  // Update total remaining and percentage
  this.totalRemaining = this.totalBudget - this.totalSpent;
  this.totalPercentageUsed = this.totalBudget > 0 ? (this.totalSpent / this.totalBudget) * 100 : 0;
  
  next();
});

// Virtual for formatted amounts
budgetSchema.virtual('formattedTotalBudget').get(function() {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD'
  }).format(this.totalBudget);
});

budgetSchema.virtual('formattedTotalSpent').get(function() {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD'
  }).format(this.totalSpent);
});

budgetSchema.virtual('formattedTotalRemaining').get(function() {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD'
  }).format(this.totalRemaining);
});

// Ensure virtual fields are serialized
budgetSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Budget', budgetSchema);
