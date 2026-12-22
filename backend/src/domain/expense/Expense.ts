import { CalculationProfileRef } from '../calculation/CalculationProfile';
import { GroupId } from '../group/GroupId';
import { Money } from '../money/Money';
import { UserId } from '../user/UserId';
import { EqualSplitStrategy, SplitShare } from './EqualSplitStrategy';
import { ExpenseId } from './ExpenseId';
import { NewExpense } from './NewExpense';

export type ExpenseStatus = 'ACTIVE' | 'DELETED';
export type SplitType = 'EQUAL' | 'EXACT_AMOUNT' | 'PERCENTAGE' | 'SHARES' | 'CUSTOM';

export interface ExpenseProps {
  id: ExpenseId;
  groupId: GroupId;
  title: string;
  description: string | null;
  categoryId: string | null;
  paidBy: UserId;
  amount: Money;
  exchangeRate: string;
  expenseDate: Date;
  expenseTime: string | null;
  splitType: SplitType;
  shares: SplitShare[];
  calculationProfile: CalculationProfileRef;
  status: ExpenseStatus;
  version: number;
  createdBy: UserId;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Un pago de un único miembro dentro de un grupo, con su reparto ya resuelto (docs/domain/Expense.md).
 * Por ahora todo gasto va en la moneda base del grupo: tasa 1 y monto convertido igual al original.
 */
export class Expense {
  private constructor(private readonly props: ExpenseProps) {}

  static create(
    id: ExpenseId,
    groupId: GroupId,
    data: NewExpense,
    calculationProfile: CalculationProfileRef,
    createdBy: UserId,
    now: Date,
  ): Expense {
    return new Expense({
      id,
      groupId,
      ...expenseFields(data),
      exchangeRate: '1',
      calculationProfile,
      status: 'ACTIVE',
      version: 1,
      createdBy,
      createdAt: now,
      updatedAt: now,
    });
  }

  revise(data: NewExpense, now: Date): Expense {
    return new Expense({
      ...this.props,
      ...expenseFields(data),
      version: this.version + 1,
      updatedAt: now,
    });
  }

  /** Reconstruye un gasto persistido. */
  static restore(props: ExpenseProps): Expense {
    return new Expense(props);
  }

  get id(): ExpenseId {
    return this.props.id;
  }

  get groupId(): GroupId {
    return this.props.groupId;
  }

  get title(): string {
    return this.props.title;
  }

  get description(): string | null {
    return this.props.description;
  }

  get categoryId(): string | null {
    return this.props.categoryId;
  }

  get paidBy(): UserId {
    return this.props.paidBy;
  }

  get amount(): Money {
    return this.props.amount;
  }

  get exchangeRate(): string {
    return this.props.exchangeRate;
  }

  get expenseDate(): Date {
    return this.props.expenseDate;
  }

  get expenseTime(): string | null {
    return this.props.expenseTime;
  }

  get splitType(): SplitType {
    return this.props.splitType;
  }

  get shares(): readonly SplitShare[] {
    return this.props.shares;
  }

  get calculationProfile(): CalculationProfileRef {
    return this.props.calculationProfile;
  }

  get status(): ExpenseStatus {
    return this.props.status;
  }

  get version(): number {
    return this.props.version;
  }

  get createdBy(): UserId {
    return this.props.createdBy;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get updatedAt(): Date {
    return this.props.updatedAt;
  }
}

function expenseFields(
  data: NewExpense,
): Pick<
  ExpenseProps,
  | 'title'
  | 'description'
  | 'categoryId'
  | 'paidBy'
  | 'amount'
  | 'expenseDate'
  | 'expenseTime'
  | 'splitType'
  | 'shares'
> {
  return {
    title: data.title,
    description: data.description,
    categoryId: data.categoryId,
    paidBy: data.paidBy,
    amount: data.amount,
    expenseDate: data.expenseDate,
    expenseTime: data.expenseTime,
    splitType: data.exactShares
      ? 'EXACT_AMOUNT'
      : data.percentageShares
        ? 'PERCENTAGE'
        : data.weightedShares
          ? 'SHARES'
          : data.customShares
            ? 'CUSTOM'
            : 'EQUAL',
    shares:
      data.exactShares ??
      data.percentageShares ??
      data.weightedShares ??
      data.customShares ??
      new EqualSplitStrategy().split(data.amount, data.participants),
  };
}
