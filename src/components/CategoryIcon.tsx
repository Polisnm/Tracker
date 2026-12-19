import React from 'react';
import {
  Utensils,
  Car,
  Receipt,
  ShoppingBag,
  HeartPulse,
  MoreHorizontal,
  Landmark,
  CreditCard,
  Home,
  Repeat,
  Zap,
} from 'lucide-react';
import type { ExpenseCategory, ReminderType } from '../types/moneyMate';

export function CategoryIcon({
  category,
  className = 'w-4 h-4',
}: {
  category: ExpenseCategory;
  className?: string;
}) {
  switch (category) {
    case 'Food':
      return <Utensils className={className} />;
    case 'Travel':
      return <Car className={className} />;
    case 'Bills':
      return <Receipt className={className} />;
    case 'Shopping':
      return <ShoppingBag className={className} />;
    case 'Health':
      return <HeartPulse className={className} />;
    default:
      return <MoreHorizontal className={className} />;
  }
}

export function ReminderIcon({
  type,
  className = 'w-4 h-4',
}: {
  type: ReminderType;
  className?: string;
}) {
  switch (type) {
    case 'EMI':
      return <Landmark className={className} />;
    case 'Credit Card Bill':
      return <CreditCard className={className} />;
    case 'Rent':
      return <Home className={className} />;
    case 'Subscription':
      return <Repeat className={className} />;
    default:
      return <Zap className={className} />;
  }
}
