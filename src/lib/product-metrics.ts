import type {ProductMetricSubmission} from '../../shared/product-analytics';

export function recordProductMetric(metric: ProductMetricSubmission): void {
  void fetch('/api/metrics', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(metric),
    keepalive: true,
  }).catch(() => undefined);
}
