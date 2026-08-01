import {
  cleanupExpiredPets,
  reconcileOrphanPetImages,
} from './community/maintenance';
import {capturePetStatsMonthly} from './pet-stats';
import {sendWeeklyProductReport} from './product-report';

const CLEANUP_CRON = '17 3 * * *';
const WEEKLY_REPORT_CRON = '0 13 * * MON';
const MONTHLY_STATS_CRON = '7 4 1 * *';

export async function handleScheduled(
  controller: ScheduledController,
  env: Env,
): Promise<void> {
  if (controller.cron === CLEANUP_CRON) {
    const deleted = await cleanupExpiredPets(env);
    const orphanImagesDeleted = await reconcileOrphanPetImages(env);
    console.log(JSON.stringify({
      level: 'info',
      message: 'pet_cleanup_complete',
      deleted,
      orphanImagesDeleted,
    }));
    return;
  }
  if (controller.cron === MONTHLY_STATS_CRON) {
    const census = await capturePetStatsMonthly(env, controller.scheduledTime);
    console.log(JSON.stringify({
      level: 'info',
      message: 'pet_stats_monthly_captured',
      ...census,
    }));
    return;
  }
  if (controller.cron === WEEKLY_REPORT_CRON) {
    await sendWeeklyProductReport(env, controller.scheduledTime);
    console.log(JSON.stringify({
      level: 'info',
      message: 'weekly_product_report_sent',
      scheduledTime: controller.scheduledTime,
    }));
    return;
  }
  console.warn(JSON.stringify({
    level: 'warn',
    message: 'unknown_cron_trigger',
    cron: controller.cron,
  }));
}
