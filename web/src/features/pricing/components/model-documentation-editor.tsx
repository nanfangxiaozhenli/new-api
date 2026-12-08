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
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Markdown } from '@/components/ui/markdown'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'

import {
  documentationSchema,
  type DocumentationFormValues,
} from '../lib/documentation-form'

export default function DocumentationEditor(props: {
  content: string
  pending: boolean
  failed: boolean
  onSave: (content: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [tab, setTab] = useState('edit')
  const form = useForm<DocumentationFormValues>({
    resolver: zodResolver(documentationSchema),
    defaultValues: { content: props.content },
  })
  const content = form.watch('content')
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !props.pending) props.onClose()
      }}
      title={t('Edit documentation')}
      description={t(
        'Edit the shared API guide in Markdown. Changes apply to every model documentation entry. Use headings to organize the table of contents.'
      )}
      contentClassName='sm:max-w-4xl'
      showCloseButton={!props.pending}
      footer={
        <>
          <Button
            variant='outline'
            disabled={props.pending}
            onClick={props.onClose}
          >
            {t('Cancel')}
          </Button>
          <Button
            disabled={props.pending}
            onClick={form.handleSubmit(
              (values) => props.onSave(values.content),
              () => setTab('edit')
            )}
          >
            {props.pending ? t('Saving...') : t('Save')}
          </Button>
        </>
      }
    >
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(
            (values) => props.onSave(values.content),
            () => setTab('edit')
          )}
        >
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value='edit'>{t('Edit')}</TabsTrigger>
              <TabsTrigger value='preview'>{t('Preview')}</TabsTrigger>
            </TabsList>
            <TabsContent value='edit'>
              <FormField
                control={form.control}
                name='content'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Documentation content')}</FormLabel>
                    <FormControl>
                      <Textarea
                        {...field}
                        disabled={props.pending}
                        className='min-h-80 font-mono text-sm'
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </TabsContent>
            <TabsContent value='preview' className='min-h-80'>
              <Markdown>{content}</Markdown>
            </TabsContent>
          </Tabs>
          {props.failed && (
            <p role='alert' className='text-destructive mt-3 text-sm'>
              {t('Failed to save documentation. Your changes have been kept.')}
            </p>
          )}
        </form>
      </Form>
    </Dialog>
  )
}
