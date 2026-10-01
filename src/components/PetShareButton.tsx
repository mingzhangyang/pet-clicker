import type {PetSummary} from '../../shared/types';
import type {PetShareSource} from '../../shared/product-analytics';
import {recordProductMetric} from '../lib/product-metrics';
import {useI18n} from '../lib/i18n';
import ShareLinkButton from './ShareLinkButton';

export default function PetShareButton({
  pet,
  source,
  className,
}: {
  pet: PetSummary;
  source: PetShareSource;
  className?: string;
}) {
  const {t} = useI18n();
  return (
    <ShareLinkButton
      url={new URL(
        `/pet/${encodeURIComponent(pet.id)}/`,
        window.location.origin,
      ).toString()}
      title={t('share.petTitle', {name: pet.nickname})}
      text={t('share.petText', {name: pet.nickname})}
      label={t('game.share')}
      className={className}
      onStart={() =>
        recordProductMetric({event: 'pet_share_started', petId: pet.id, source})
      }
      onComplete={(outcome) =>
        recordProductMetric({
          event: 'pet_share_completed',
          petId: pet.id,
          source,
          outcome,
        })
      }
    />
  );
}
