import type { EventData, IconData, IconInfos } from '~/types/plannerData';
// useTranslation import
import { useTranslation } from 'react-i18next';
import { EquipmentItemIcon } from '../../../components/common/equipmentCommon';
import { FaUndo } from 'react-icons/fa';
import { Dialog } from '~/components/ui/Dialog';
import { Button } from '~/components/ui/Button';

export const EquipmentFilterModal = ({
  isOpen,
  onClose,
  allFarmableItems,
  itemFilter,
  setItemFilter,
  eventDataForIcon,
  iconData,
  // iconInfoData,
}: {
  isOpen: boolean;
  onClose: () => void;
  allFarmableItems: string[];
  itemFilter: Set<string>;
  setItemFilter: React.Dispatch<React.SetStateAction<Set<string>>>;
  eventDataForIcon: EventData;
  iconData: IconData;
  // iconInfoData: IconInfos;
}) => {
  // Use useTranslation hook
  const { t } = useTranslation('planner');

  if (!isOpen) return null;
  const toggleItem = (itemKey: string) => {
    const newFilter = new Set(itemFilter);
    if (newFilter.has(itemKey)) {
      newFilter.delete(itemKey);
    } else {
      newFilter.add(itemKey);
    }
    setItemFilter(newFilter);
  };

  return (
    <Dialog title={t('equipment.itemFilter')} onClose={onClose} className="max-h-[80dvh] sm:max-w-2xl">
      <div className="min-h-0 overflow-y-auto p-4">
        <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-4">{t('equipment.filterModalDesc')}</p>
        <div className="flex flex-wrap gap-2">
          {allFarmableItems.map((key) => {
            const isSelected = itemFilter.has(key);
            const itemType = key.split('_')[0] as keyof IconInfos;
            const itemId = key.split('_')[1];
            // itemInfo/tierLabel now handled internally by EquipmentItemIcon.
            return (
              <button
                key={key}
                onClick={() => toggleItem(key)}
                className={`p-1 rounded-md transition-all ${isSelected ? 'bg-blue-100 dark:bg-blue-900 ring-2 ring-blue-500' : 'bg-neutral-100 dark:bg-neutral-700 opacity-60 hover:opacity-100'}`}
              >
                <EquipmentItemIcon type={itemType} itemId={itemId} amount={0} size={12} eventData={eventDataForIcon} iconData={iconData} />
              </button>
            );
          })}
        </div>
        {itemFilter.size > 0 && (
          <Button onClick={() => setItemFilter(new Set())} variant="danger" className="mt-4">
            <FaUndo size={10} /> {t('equipment.resetFilter')}
          </Button>
        )}
      </div>
    </Dialog>
  );
};
