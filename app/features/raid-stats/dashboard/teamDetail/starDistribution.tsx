import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { StudentIcon } from '~/components/student/studentIcon';
import { StarRating } from '~/components/student/StarRating';
import { useIsDarkState } from '~/store/isDarkState';
import type { Character, ReportEntryRank, ReportStudentData } from '~/types/raidReport';
import { getBackgroundRatingColor, getCharacterStarValue } from '~/utils/raid/report';
import { ChartTooltipCard } from '../ChartTooltipCard';

interface CustomBarLabelProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  value?: number;
  total?: number;
}

export type StarChartEntry = { name: string; [key: string]: number | string };

export interface StarRow {
  studentId: number;
  data: StarChartEntry[];
  total: number;
}

export interface StarGroup {
  // 0-based party index in report mode, null when there is only one party to show
  partyIndex: number | null;
  rows: StarRow[];
}

export const teamIds = (team: { m: (Character | null)[]; s: (Character | null)[] }): number[] => [...team.m, ...team.s].filter((c): c is Character => !!c?.id).map((c) => c.id);

const CustomBarLabel = ({ x = 0, y = 0, width = 0, height = 0, value = 0, total }: CustomBarLabelProps) => {
  if (value === 0 || !total || width < 35) {
    return null;
  }

  const percentage = ((value / total) * 100).toFixed(1);
  const cx = x + width / 2;
  const cy = y + height / 2;

  return (
    <g transform={`translate(${cx}, ${cy})`}>
      <text x={0} y={0} textAnchor="middle" dominantBaseline="central" fill="white" fontWeight="bold" fontSize="8">
        {/* First line of text */}
        <tspan x="0" dy="-0.7em">
          {value}
        </tspan>
        {/* Second line of text */}
        <tspan x="0" dy="1.4em">
          {percentage}%
        </tspan>
      </text>
    </g>
  );
};

export const StarRatingDistributionBarChart: React.FC<{
  studentChartInfo: {
    data: StarChartEntry[];
    total: number;
  };
  studentId: number;
  studentData: ReportStudentData;
}> = ({ studentChartInfo, studentId, studentData }) => {
  if (!studentChartInfo || !studentChartInfo.data.length) {
    return null;
  }

  const { isDark } = useIsDarkState();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const handleMouseEnter = (index: number) => {
    setActiveIndex(index);
  };

  const handleMouseLeave = () => {
    setActiveIndex(null);
  };

  const chartDataWithTotal = studentChartInfo.data.map((d) => ({
    ...d,
    total: studentChartInfo.total,
  }));

  const dataKeys = Object.keys(chartDataWithTotal[0]).filter((key) => key !== 'total' && key != 'name');

  return (
    <>
      <div className="shrink-0 w-10">
        <StudentIcon character={{ id: studentId } as Character} student={studentData[studentId]} />
      </div>
      <div className="grow h-10">
        <ResponsiveContainer width="100%" height={40}>
          <BarChart data={chartDataWithTotal} layout="vertical" margin={{ top: 5, right: 0, left: 0, bottom: 5 }}>
            <XAxis type="number" hide domain={[0, studentChartInfo.total]} />
            <YAxis type="category" dataKey="name" hide />
            <Tooltip
              isAnimationActive={false}
              wrapperStyle={{ zIndex: 50 }}
              content={({ payload, active }) => {
                if (active && payload && payload.length) {
                  const hovered = payload.find((v) => String(activeIndex) == String(v.dataKey).replace('★', '')); // Data from the current hover bar
                  if (!hovered) return null;
                  const total = (hovered.payload as { total?: number }).total; // Total headcount
                  if (!total) return null;

                  const rows = payload.filter((v) => Number(v.value) > 0);
                  if (Number(hovered.value) === 0) return null;

                  return (
                    <ChartTooltipCard className="flex flex-col gap-0.5">
                      {rows.map((row) => {
                        const value = Number(row.value); // Number of persons of star level
                        const isActive = row.dataKey === hovered.dataKey;
                        return (
                          <div
                            key={String(row.dataKey)}
                            className={`flex items-center gap-1.5 px-1 ${isActive ? 'bg-neutral-200 dark:bg-neutral-700 font-bold' : 'text-neutral-500 dark:text-neutral-400'}`}
                          >
                            <span className="block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: row.fill }}></span>
                            <span>
                              <StarRating n={Number(String(row.dataKey).replace('★', ''))} />
                            </span>
                            <span className={isActive ? 'font-bold' : ''}>{value.toLocaleString()}</span>
                            <span className={isActive ? '' : 'text-neutral-500 dark:text-neutral-400'}>{`(${((value / total) * 100).toFixed(1)}%)`}</span>
                          </div>
                        );
                      })}
                    </ChartTooltipCard>
                  );
                }

                return null;
              }}
              cursor={{ fill: 'rgba(150, 150, 150, 0.1)' }} // Hover Background Effect
            />
            {dataKeys
              .sort((x, y) => {
                const a = parseInt(x, 10);
                const b = parseInt(y, 10);
                const a_ = a < 0 ? -a + 1000 : a;
                const b_ = b < 0 ? -b + 1000 : b;
                return a_ - b_;
              })
              .map((key) => {
                // Extract the number 8 from '8★'.
                const star = parseInt(key, 10);
                return (
                  <Bar
                    key={key}
                    dataKey={key}
                    stackId="a"
                    fill={getBackgroundRatingColor(star, isDark) || '#ccc'}
                    onMouseEnter={() => handleMouseEnter(star)}
                    onMouseLeave={handleMouseLeave}
                    isAnimationActive={false}
                  >
                    <LabelList
                      dataKey={key}
                      content={React.cloneElement(<CustomBarLabel />, {
                        total: studentChartInfo.total,
                      })}
                    />
                  </Bar>
                );
              })}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
};

/**
 * Star level counts per student of a composition. Report mode with a multi-party layout gets one group per party
 * (matched by party membership, then by slot); otherwise a single group, and party mode counts only that party.
 */
export function computeStarGroups(entries: ReportEntryRank[], ids: number[], studentData: ReportStudentData, analysisUnit?: 'team' | 'report', partyLayout?: number[][]): StarGroup[] {
  const uniqueIds = [...new Set(ids)];
  const compKey = ids.join(',');
  // Groups to display: one per party in report mode (multi-party), otherwise a single flat group
  const layout: number[][] = analysisUnit === 'report' && partyLayout && partyLayout.length > 1 ? partyLayout : [uniqueIds];
  const isSplit = layout.length > 1;
  const layoutKeys = layout.map((ids) => [...ids].sort((a, b) => a - b).join(','));
  const groupCounts: Map<number, { [starKey: string]: number }>[] = layout.map((ids) => new Map(ids.map((sid) => [sid, {}])));

  const addChar = (groupIdx: number, char: Character) => {
    const counts = groupCounts[groupIdx]?.get(char.id);
    if (!counts) return;
    const star = getCharacterStarValue(char);
    if (typeof star !== 'number' || isNaN(star)) return;
    const starKey = `${star}★`;
    counts[starKey] = (counts[starKey] || 0) + 1;
  };

  for (const entry of entries) {
    const used = new Set<number>();
    entry.t.forEach((team, tIdx) => {
      const ids = teamIds(team);
      if (ids.length === 0) return;
      const key = [...ids].sort((a, b) => a - b).join(',');
      let groupIdx = -1;
      if (!isSplit) {
        // Party mode only counts the selected party itself, not other parties in the same report
        if (analysisUnit === 'team' && key !== compKey) return;
        groupIdx = 0;
      } else {
        // Match by party membership first, fall back to the party slot
        groupIdx = layoutKeys.findIndex((k, i) => k === key && !used.has(i));
        if (groupIdx < 0 && tIdx < layout.length && !used.has(tIdx)) groupIdx = tIdx;
        if (groupIdx < 0) return;
        used.add(groupIdx);
      }
      for (const char of [...team.m, ...team.s]) {
        if (char?.id) addChar(groupIdx, char);
      }
    });
  }

  return layout.map((ids, groupIdx) => ({
    partyIndex: isSplit ? groupIdx : null,
    rows: ids.flatMap((studentId) => {
      const counts = groupCounts[groupIdx].get(studentId) ?? {};
      const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
      if (total === 0) return [];
      return [{ studentId, data: [{ ...counts, name: studentData[studentId]?.Name || `ID: ${studentId}` }], total }];
    }),
  }));
}

/** Star distribution bars per student, one block per party when the composition spans several parties. */
export const StarDistribution: React.FC<{ groups: StarGroup[]; studentData: ReportStudentData; selectedStudentId?: 'all' | number }> = ({
  groups: starGroups,
  studentData,
  selectedStudentId = 'all',
}) => {
  const { t: t_ui } = useTranslation('ui');
  return (
    <div>
      <h4 className="font-bold text-center mb-2">{t_ui('starDistribution')}</h4>
      <div className={starGroups.length > 1 ? 'grid gap-x-6 gap-y-4 md:grid-cols-2' : 'flex flex-col gap-2'}>
        {starGroups.map((group) => {
          const rows = selectedStudentId === 'all' ? group.rows : group.rows.filter((r) => r.studentId === selectedStudentId);
          if (rows.length === 0) return null;
          return (
            <div key={group.partyIndex ?? 'all'} className="flex flex-col gap-2">
              {group.partyIndex !== null && (
                <div className="text-xs font-mono text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-700 pb-1">T{group.partyIndex + 1}</div>
              )}
              {rows.map((row) => (
                <div key={row.studentId} className="relative hover:z-20 flex items-center gap-2">
                  <StarRatingDistributionBarChart studentChartInfo={row} studentId={row.studentId} studentData={studentData} />
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
};
