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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { ModelDocumentationContent } from '../components/model-documentation'
import { PricingTable } from '../components/pricing-table'

let client: QueryClient
const previousUser = useAuthStore.getState().auth.user
beforeEach(() => {
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })
  useAuthStore.setState((state) => ({ auth: { ...state.auth, user: null } }))
})
afterEach(() => {
  client.clear()
  useAuthStore.setState((state) => ({
    auth: { ...state.auth, user: previousUser },
  }))
})

function renderDocumentation(role?: number) {
  if (role) {
    useAuthStore.setState((state) => ({
      auth: { ...state.auth, user: { id: 1, username: 'docs-user', role } },
    }))
  }
  return render(
    <QueryClientProvider client={client}>
      <ModelDocumentationContent />
    </QueryClientProvider>
  )
}

describe('model documentation', () => {
  it('loads one shared guide and builds a collapsible directory from rendered headings', async () => {
    const user = userEvent.setup()
    const get = vi
      .spyOn(api, 'get')
      .mockResolvedValue({
        data: {
          success: true,
          data: {
            content:
              '## Images\n\n### Request\n\n## Videos\n\n```text\n## Not a section\n```',
          },
        },
      })
    renderDocumentation()
    const navigation = await screen.findByRole('navigation', {
      name: 'On this page',
    })
    expect(get).toHaveBeenCalledWith('/api/model-documentation')
    const images = within(navigation).getByRole('link', { name: 'Images' })
    expect(images).toHaveAttribute(
      'href',
      `#${screen.getByRole('heading', { name: 'Images' }).id}`
    )
    expect(within(navigation).getAllByRole('link')).toHaveLength(3)
    expect(
      within(navigation).queryByText('Not a section')
    ).not.toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: 'On this page' })
    toggle.focus()
    await user.keyboard('{Enter}')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.keyboard('{Enter}')
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    act(() =>
      client.setQueryData(['model-documentation'], {
        content: '## Updated guide',
      })
    )
    expect(
      await screen.findByRole('link', { name: 'Updated guide' })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Images' })
    ).not.toBeInTheDocument()
  })

  it.each([undefined, 1])(
    'shows published Markdown without editing controls for role %s',
    async (role) => {
      vi.spyOn(api, 'get').mockResolvedValue({
        data: {
          success: true,
          data: {
            content:
              '# API guide\n\n<script>alert(1)</script>[unsafe](javascript:alert(1))',
          },
        },
      })
      const { container } = renderDocumentation(role)
      expect(
        await screen.findByRole('heading', { name: 'API guide' })
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Edit documentation' })
      ).not.toBeInTheDocument()
      expect(container.querySelector('script')).toBeNull()
      expect(container.querySelector('a[href^="javascript:"]')).toBeNull()
    }
  )

  it('shows an empty state when no document has been published', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: { content: '' } },
    })
    renderDocumentation()
    expect(await screen.findByText('No documentation yet')).toBeInTheDocument()
  })

  it('lets an administrator preview and save content, then displays the saved document', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: { content: '# Old guide' } },
    })
    const save = vi.spyOn(api, 'put').mockResolvedValue({
      data: { success: true, data: { content: '# New guide' } },
    })
    renderDocumentation(10)
    await user.click(
      await screen.findByRole('button', { name: 'Edit documentation' })
    )
    const input = await screen.findByLabelText('Documentation content')
    await user.clear(input)
    await user.type(input, '# New guide')
    await user.click(screen.getByRole('tab', { name: 'Preview' }))
    expect(
      within(screen.getByRole('dialog')).getByRole('heading', {
        name: 'New guide',
      })
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    expect(save).toHaveBeenCalledWith('/api/model-documentation', {
      content: '# New guide',
    })
    expect(
      screen.getByRole('heading', { name: 'New guide' })
    ).toBeInTheDocument()
  })

  it('keeps the draft on business failure and cancels without publishing it', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: { content: '# Published' } },
    })
    const save = vi.spyOn(api, 'put').mockResolvedValue({
      data: { success: false, message: 'Storage unavailable' },
    })
    renderDocumentation(100)
    await user.click(
      await screen.findByRole('button', { name: 'Edit documentation' })
    )
    const input = await screen.findByLabelText('Documentation content')
    await user.clear(input)
    await user.type(input, 'Unsaved draft')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your changes have been kept'
    )
    expect(input).toHaveValue('Unsaved draft')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    expect(
      screen.getByRole('heading', { name: 'Published' })
    ).toBeInTheDocument()
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('rejects oversized UTF-8 content before saving', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockResolvedValue({
      data: { success: true, data: { content: '' } },
    })
    const save = vi.spyOn(api, 'put')
    renderDocumentation(10)
    await user.click(
      await screen.findByRole('button', { name: 'Edit documentation' })
    )
    fireEvent.change(await screen.findByLabelText('Documentation content'), {
      target: { value: '文'.repeat(90000) },
    })
    await user.click(screen.getByRole('tab', { name: 'Preview' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(
      await screen.findByText('Documentation must be at most 256 KiB')
    ).toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('tab', { name: 'Edit' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  })

  it('shows a retry action after a load failure', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get')
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce({
        data: { success: true, data: { content: '# Recovered' } },
      })
    renderDocumentation()
    await user.click(
      await screen.findByRole('button', { name: /retry|try again/i })
    )
    expect(
      await screen.findByRole('heading', { name: 'Recovered' })
    ).toBeInTheDocument()
  })

  it('opens table documentation without opening the model details', async () => {
    const user = userEvent.setup()
    const onModelClick = vi.fn()
    render(
      <QueryClientProvider client={client}>
        <PricingTable
          models={[
            {
              id: 1,
              model_name: 'vendor/model',
              quota_type: 0,
              model_ratio: 1,
              completion_ratio: 1,
              enable_groups: [],
            },
          ]}
          onModelClick={onModelClick}
        />
      </QueryClientProvider>
    )
    await user.click(screen.getByRole('button', { name: 'View documentation' }))
    expect(onModelClick).toHaveBeenCalledExactlyOnceWith(
      'vendor/model',
      'documentation'
    )
  })
})
