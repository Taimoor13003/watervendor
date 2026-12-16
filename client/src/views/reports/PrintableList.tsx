import GlobalStyles from '@mui/material/GlobalStyles'
import Portal from '@mui/material/Portal'

// A report printed as plain numbered pages. The list sits directly under <body>
// and everything else is switched off with display:none, so no blank pages follow.
const PRINT_ID = 'printable-list'
const printStyles = {
  [`#${PRINT_ID}`]: { display: 'none' },
  '@media print': {
    [`body > *:not(#${PRINT_ID})`]: { display: 'none !important' },
    [`#${PRINT_ID}`]: { display: 'block !important' },
    // Chrome drops @page margins unless the print dialog's Margins is Default, so
    // the white space is padding. The office printer also stops about 262 mm down
    // the sheet, which is why a page holds only 35 one-line rows.
    '@page': { size: 'A4 portrait', margin: 0 }
  }
} as const
const PAGE_PADDING = '14mm 15mm 0'
const ROWS_PER_PAGE = 35

const cell = {
  border: '1px solid #999',
  padding: '3px 5px',
  fontSize: '10.5px',
  lineHeight: '16px',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis'
} as const

export type PrintColumn = { title: string; width: string; align?: 'left' | 'right' }

type Props = { title: string; subtitle: string; columns: PrintColumn[]; rows: Array<Array<string | number>> }

const PrintableList = ({ title, subtitle, columns, rows }: Props) => {
  const pages: Props['rows'][] = []
  for (let start = 0; start < rows.length; start += ROWS_PER_PAGE) pages.push(rows.slice(start, start + ROWS_PER_PAGE))

  return (
    <>
      <GlobalStyles styles={printStyles} />
      <Portal>
        <div id={PRINT_ID}>
          {pages.map((pageRows, pageIndex) => (
            <div
              key={pageIndex}
              style={{
                fontFamily: 'Arial, sans-serif',
                color: '#000',
                boxSizing: 'border-box',
                padding: PAGE_PADDING,
                breakAfter: pageIndex === pages.length - 1 ? 'auto' : 'page'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <div style={{ fontSize: '16px', fontWeight: 700 }}>{title}</div>
                <div style={{ fontSize: '11px' }}>
                  Page {pageIndex + 1} of {pages.length}
                </div>
              </div>
              <div style={{ fontSize: '11px', margin: '2px 0 8px' }}>{subtitle}</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
                <thead>
                  <tr>
                    <th style={{ ...cell, width: '6%', textAlign: 'right' }}>#</th>
                    {columns.map(column => (
                      <th key={column.title} style={{ ...cell, width: column.width, textAlign: column.align ?? 'left' }}>
                        {column.title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      <td style={{ ...cell, textAlign: 'right' }}>{pageIndex * ROWS_PER_PAGE + rowIndex + 1}</td>
                      {row.map((value, columnIndex) => (
                        <td key={columnIndex} style={{ ...cell, textAlign: columns[columnIndex].align ?? 'left' }}>
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </Portal>
    </>
  )
}

export default PrintableList
