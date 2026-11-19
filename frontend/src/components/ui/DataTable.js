import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton, cx } from './Button';
import { ErrorState, SkeletonList } from './Feedback';

const INTERACTIVE = 'button, a, input, select, textarea, label, [role="button"]';

const isBlank = (value) => value === null || value === undefined || value === '';

// Blank values always sort last, whichever direction is active.
function compare(a, b, direction) {
  if (isBlank(a) && isBlank(b)) return 0;
  if (isBlank(a)) return 1;
  if (isBlank(b)) return -1;
  const result =
    typeof a === 'number' && typeof b === 'number'
      ? a - b
      : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  return direction * result;
}

export function DataTable({
  columns,
  rows,
  rowKey = 'id',
  loading = false,
  error = null,
  onRetry,
  empty,
  onRowClick,
  rowClassName,
  selectable = false,
  selected,
  onSelectedChange,
  defaultSort = null,
  pageSize,
  caption,
  dense = false,
  flush = false,
  className,
}) {
  const getKey = typeof rowKey === 'function' ? rowKey : (row) => row[rowKey];
  const [sort, setSort] = useState(defaultSort);
  const [page, setPage] = useState(0);

  const sortedRows = useMemo(() => {
    if (!sort) return rows;
    const column = columns.find((col) => col.key === sort.key);
    if (!column) return rows;
    const accessor = column.sortValue || ((row) => row[column.key]);
    const direction = sort.dir === 'desc' ? -1 : 1;
    return [...rows].sort((a, b) => compare(accessor(a), accessor(b), direction));
  }, [rows, sort, columns]);

  const pageCount = pageSize ? Math.max(1, Math.ceil(sortedRows.length / pageSize)) : 1;

  useEffect(() => {
    if (page > pageCount - 1) setPage(pageCount - 1);
  }, [page, pageCount]);

  const visibleRows = pageSize ? sortedRows.slice(page * pageSize, page * pageSize + pageSize) : sortedRows;

  const toggleSort = (key) => {
    setPage(0);
    setSort((current) => {
      if (!current || current.key !== key) return { key, dir: 'asc' };
      if (current.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  };

  const allKeys = sortedRows.map(getKey);
  const selectedCount = selectable && selected ? allKeys.filter((key) => selected.has(key)).length : 0;
  const allSelected = selectable && allKeys.length > 0 && selectedCount === allKeys.length;

  const toggleAll = () => {
    onSelectedChange(allSelected ? new Set() : new Set(allKeys));
  };

  const toggleRow = (key) => {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onSelectedChange(next);
  };

  if (error) return <ErrorState onRetry={onRetry} />;
  if (loading && rows.length === 0) return <SkeletonList rows={5} />;
  if (rows.length === 0) return empty || null;

  return (
    <div className={cx('ui-table-shell', flush && 'ui-table-shell--flush', className)}>
      <div className="ui-table-wrap">
        <table className={cx('ui-table', dense && 'ui-table--dense', onRowClick && 'ui-table--interactive')}>
          {caption && <caption className="ui-sr-only">{caption}</caption>}
          <thead>
            <tr>
              {selectable && (
                <th scope="col" className="ui-table__select">
                  <input
                    type="checkbox"
                    aria-label="Select all rows"
                    checked={allSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = selectedCount > 0 && !allSelected;
                    }}
                    onChange={toggleAll}
                  />
                </th>
              )}
              {columns.map((column) => {
                const sortable = column.sortable !== false && column.header && !column.actions;
                const active = sort?.key === column.key;
                const SortIcon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    className={cx(column.align && `is-${column.align}`, column.hideOnMobile && 'ui-hide-mobile', column.className)}
                    style={column.width ? { width: column.width } : undefined}
                    aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  >
                    {sortable ? (
                      <button type="button" className={cx('ui-table__sort', active && 'is-active')} onClick={() => toggleSort(column.key)}>
                        {column.header}
                        <SortIcon size={13} aria-hidden="true" />
                      </button>
                    ) : (
                      column.header || <span className="ui-sr-only">{column.srHeader || 'Actions'}</span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, index) => {
              const key = getKey(row);
              const isSelected = selectable && selected?.has(key);
              return (
                <tr
                  key={key}
                  className={cx(isSelected && 'is-selected', rowClassName?.(row, index + (pageSize ? page * pageSize : 0)))}
                  tabIndex={onRowClick ? 0 : undefined}
                  onClick={
                    onRowClick
                      ? (event) => {
                          if (event.target.closest(INTERACTIVE)) return;
                          onRowClick(row);
                        }
                      : undefined
                  }
                  onKeyDown={
                    onRowClick
                      ? (event) => {
                          if (event.target !== event.currentTarget) return;
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            onRowClick(row);
                          }
                        }
                      : undefined
                  }
                >
                  {selectable && (
                    <td className="ui-table__select">
                      <input
                        type="checkbox"
                        aria-label={`Select row ${index + 1}`}
                        checked={Boolean(isSelected)}
                        onChange={() => toggleRow(key)}
                      />
                    </td>
                  )}
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={cx(column.align && `is-${column.align}`, column.hideOnMobile && 'ui-hide-mobile', column.actions && 'ui-table__actions', column.className)}
                      data-label={column.mobileLabel ?? (typeof column.header === 'string' ? column.header : '')}
                    >
                      {column.render ? column.render(row, index + (pageSize ? page * pageSize : 0)) : row[column.key]}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pageSize && sortedRows.length > pageSize && (
        <div className="ui-table__pagination">
          <span className="ui-table__range">
            {page * pageSize + 1}–{Math.min(sortedRows.length, (page + 1) * pageSize)} of {sortedRows.length}
          </span>
          <IconButton icon={ChevronLeft} label="Previous page" size="sm" variant="secondary" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} />
          <IconButton icon={ChevronRight} label="Next page" size="sm" variant="secondary" onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))} disabled={page >= pageCount - 1} />
        </div>
      )}
    </div>
  );
}
