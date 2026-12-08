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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { PublicLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { handleServerError } from '@/lib/handle-server-error'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import {
  getModelDocumentation,
  saveModelDocumentation,
} from '../documentation-api'
import { DocumentationArticle } from './documentation-article'

const DocumentationEditor = lazy(() => import('./model-documentation-editor'))

export function ModelDocumentationContent() {
  const { t } = useTranslation()
  const canEdit = useAuthStore(
    (state) => (state.auth.user?.role ?? 0) >= ROLE.ADMIN
  )
  const [editing, setEditing] = useState(false)
  const queryClient = useQueryClient()
  const queryKey = ['model-documentation']
  const document = useQuery({
    queryKey,
    queryFn: getModelDocumentation,
  })
  const save = useMutation({
    mutationFn: saveModelDocumentation,
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data)
      setEditing(false)
      toast.success(t('Saved successfully'))
    },
    onError: (error) => handleServerError(error),
  })

  if (document.isPending) return <LoadingState />
  if (document.isError) {
    return <ErrorState onRetry={() => void document.refetch()} />
  }

  return (
    <div className='space-y-6'>
      <header className='flex flex-wrap items-start justify-between gap-4 border-b pb-5'>
        <div className='min-w-0 flex-1'>
          <h1 className='text-2xl font-semibold'>{t('API documentation')}</h1>
          <p className='text-muted-foreground mt-2 text-sm'>
            {t('One shared guide for all models and API endpoints.')}
          </p>
        </div>
        {canEdit && (
          <Button
            variant='outline'
            onClick={() => {
              save.reset()
              setEditing(true)
            }}
          >
            {t('Edit documentation')}
          </Button>
        )}
      </header>
      {document.data.content.trim() ? (
        <DocumentationArticle content={document.data.content} />
      ) : (
        <EmptyState
          title={t('No documentation yet')}
          description={t('API documentation has not been published yet.')}
        />
      )}
      {canEdit && editing && (
        <Suspense fallback={<LoadingState />}>
          <DocumentationEditor
            content={document.data.content}
            pending={save.isPending}
            failed={save.isError}
            onSave={(content) => save.mutate(content)}
            onClose={() => {
              if (!save.isPending) setEditing(false)
            }}
          />
        </Suspense>
      )}
    </div>
  )
}

export function ModelDocumentationPage() {
  const { t } = useTranslation()
  return (
    <PublicLayout>
      <div className='mx-auto max-w-6xl space-y-5 px-4 sm:px-6'>
        <Button variant='ghost' size='sm' render={<Link to='/pricing' />}>
          {t('Back to Models')}
        </Button>
        <ModelDocumentationContent />
      </div>
    </PublicLayout>
  )
}
