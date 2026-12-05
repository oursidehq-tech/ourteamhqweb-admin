import { TrendingUp, TrendingDown, ArrowUpRight } from 'lucide-react';

export default function StatsCard({ icon: Icon, label, value, trend, color }) {
  const isNegative = trend?.startsWith('-') || /expired|overdue|issue/i.test(trend || '');
  const isPositive = trend?.startsWith('+') || /all clear|100%/i.test(trend || '');

  return (
    <div className="stats-marquee-card" style={{ '--stat-accent': color || '#10B981' }}>
      <div className="sm-card-top">
        <div className="sm-icon" style={{ backgroundColor: (color || '#10B981') + '18', color: color || '#10B981' }}>
          <Icon size={20} />
        </div>
        {trend && (
          <div className={`sm-trend ${isNegative ? 'negative' : isPositive ? 'positive' : 'neutral'}`}>
            {isNegative ? <TrendingDown size={12} /> : isPositive ? <TrendingUp size={12} /> : <ArrowUpRight size={12} />}
            <span>{trend}</span>
          </div>
        )}
      </div>
      <div className="sm-card-body">
        <h3>{value}</h3>
        <p>{label}</p>
      </div>
    </div>
  );
}
