/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { ChevronDown } from 'lucide-react'
import { memo, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Markdown } from '@/components/ui/markdown'
import { cn } from '@/lib/utils'

const DocumentationMarkdown = memo(Markdown)

type DocumentHeading = { id: string; title: string; level: number }

export function DocumentationArticle(props: { content: string }) {
  const { t } = useTranslation()
  const article = useRef<HTMLElement>(null)
  const [headings, setHeadings] = useState<DocumentHeading[]>([])

  useEffect(() => {
    // Read headings from the sanitized renderer so code blocks and raw HTML
    // follow the same rules as the displayed document.
    const elements =
      article.current?.querySelectorAll<HTMLElement>('h1, h2, h3')
    const next: DocumentHeading[] = []
    elements?.forEach((element, index) => {
      const id = `api-docs-section-${index + 1}`
      element.id = id
      element.tabIndex = -1
      next.push({
        id,
        title: element.textContent || '',
        level: Number(element.tagName.slice(1)),
      })
    })
    setHeadings(next)
    const target = [...(elements ?? [])].find(
      (element) => `#${element.id}` === window.location.hash
    )
    target?.scrollIntoView()
  }, [props.content])

  return (
    <div
      className={cn(
        'grid min-w-0 gap-8',
        headings.length > 0 && 'lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12'
      )}
    >
      {headings.length > 0 && (
        <aside className='min-w-0 lg:sticky lg:top-24 lg:max-h-[calc(100vh-8rem)] lg:self-start lg:overflow-y-auto'>
          <Collapsible defaultOpen>
            <CollapsibleTrigger className='group flex w-full items-center justify-between gap-2 border-b pb-3 text-left text-sm font-semibold'>
              {t('On this page')}
              <ChevronDown
                aria-hidden
                className='size-4 transition-transform group-data-panel-open:rotate-180'
              />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <nav
                aria-label={t('On this page')}
                className='grid gap-1 pt-3 sm:grid-cols-2 lg:grid-cols-1'
              >
                {headings.map((heading) => (
                  <a
                    key={heading.id}
                    href={`#${heading.id}`}
                    className={cn(
                      'text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded-md px-2 py-1.5 text-sm break-words focus-visible:ring-2 focus-visible:outline-none',
                      heading.level === 3 && 'pl-5'
                    )}
                  >
                    {heading.title}
                  </a>
                ))}
              </nav>
            </CollapsibleContent>
          </Collapsible>
        </aside>
      )}
      <article
        ref={article}
        className='min-w-0 [&_h1]:scroll-mt-24 [&_h2]:scroll-mt-24 [&_h3]:scroll-mt-24'
      >
        <DocumentationMarkdown>{props.content}</DocumentationMarkdown>
      </article>
    </div>
  )
}
