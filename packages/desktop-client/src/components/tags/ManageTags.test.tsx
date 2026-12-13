import React from 'react';
import { MemoryRouter } from 'react-router';

import { initServer } from '@actual-app/core/platform/client/connection';
import type { TagEntity } from '@actual-app/core/types/models';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  configureTestAppStore,
  createTestQueryClient,
  TestProviders,
} from '#mocks';
import { tagQueries } from '#tags';

import { ManageTags } from './ManageTags';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);

const tags: TagEntity[] = [
  { id: 'tag-1', tag: 'Reimbursable', color: null, description: null },
  { id: 'tag-2', tag: 'Work', color: null, description: null },
];

const createRenameTagMock = () =>
  vi.fn(async ({ id }: { id: string; tag: string }) => id);

const createCreateTagMock = () =>
  vi.fn(
    async ({
      tag,
      color,
      description,
    }: Omit<TagEntity, 'id'>): Promise<TagEntity> => ({
      id: 'new-tag-id',
      tag,
      color,
      description,
    }),
  );

describe('ManageTags', () => {
  let store: ReturnType<typeof configureTestAppStore>;
  let renameTag: ReturnType<typeof createRenameTagMock>;
  let createTag: ReturnType<typeof createCreateTagMock>;

  async function renderManageTags(
    getCounts: () => Promise<Record<string, number>>,
  ) {
    initServer({
      'tags-get': async () => tags,
      'tags-get-counts': getCounts,
      'tags-rename': renameTag,
      'tags-create': createTag,
    });

    const queryClient = createTestQueryClient();
    queryClient.setQueryData(tagQueries.list().queryKey, tags);
    store = configureTestAppStore({ queryClient });

    render(
      <TestProviders store={store} queryClient={queryClient}>
        <MemoryRouter>
          <ManageTags />
        </MemoryRouter>
      </TestProviders>,
    );
    await act(() => Promise.resolve());
  }

  beforeEach(async () => {
    renameTag = createRenameTagMock();
    createTag = createCreateTagMock();
    await renderManageTags(async () => ({ Reimbursable: 3, Work: 0 }));
  });

  function contextMenuItem(name: string) {
    const item = store
      .getState()
      .contextMenu.items.find(
        item => typeof item === 'object' && item.name === name,
      );
    return typeof item === 'object' ? item : undefined;
  }

  async function startRenaming(tagName: string) {
    await userEvent.pointer({
      target: screen.getByText(`#${tagName}`),
      keys: '[MouseRight]',
    });

    const rename = contextMenuItem('rename');
    if (!rename) {
      throw new Error('Rename context menu item not found');
    }
    await act(async () => rename.onClick?.());
  }

  function getRow(tagName: string) {
    const row = screen
      .getByText(`#${tagName}`)
      .closest<HTMLElement>('[data-testid="row"]');
    if (!row) {
      throw new Error(`Row for #${tagName} not found`);
    }
    return row;
  }

  async function selectTag(tagName: string) {
    await userEvent.click(within(getRow(tagName)).getByTestId('select'));
  }

  async function openSelectionMenu() {
    await userEvent.click(screen.getByTestId('selected-tags-select-button'));
    return screen.getByTestId('selected-tags-select-tooltip');
  }

  it('shows a Transactions column after Description', () => {
    const description = screen.getByText('Description');
    const transactions = screen.getByText('Transactions');

    expect(
      description.compareDocumentPosition(transactions) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('shows how many transactions use each tag', async () => {
    expect(
      await within(getRow('Reimbursable')).findByText('3'),
    ).toBeInTheDocument();
    expect(await within(getRow('Work')).findByText('0')).toBeInTheDocument();
  });

  it('shows a placeholder until the counts have loaded', async () => {
    let resolveCounts: (counts: Record<string, number>) => void = () =>
      undefined;
    cleanup();
    await renderManageTags(
      () =>
        new Promise(resolve => {
          resolveCounts = resolve;
        }),
    );

    expect(within(getRow('Reimbursable')).getByText('…')).toBeInTheDocument();
    expect(within(getRow('Work')).getByText('…')).toBeInTheDocument();

    await act(async () => resolveCounts({ Reimbursable: 3, Work: 0 }));

    expect(
      await within(getRow('Reimbursable')).findByText('3'),
    ).toBeInTheDocument();
    expect(within(getRow('Work')).getByText('0')).toBeInTheDocument();
  });

  it('offers renaming from the selection menu for a single tag', async () => {
    await selectTag('Reimbursable');

    const menu = await openSelectionMenu();
    await userEvent.click(within(menu).getByText('Rename'));

    expect(await screen.findByDisplayValue('Reimbursable')).toBeInTheDocument();
    // The selection is cleared so the closing menu cannot pull focus back
    // out of the input, which would leave the delete/hide hotkeys live
    expect(
      screen.queryByTestId('selected-tags-select-button'),
    ).not.toBeInTheDocument();
  });

  it('drops renaming from the row context menu for a multi-selection', async () => {
    await selectTag('Reimbursable');
    await selectTag('Work');
    await userEvent.pointer({
      target: screen.getByText('#Reimbursable'),
      keys: '[MouseRight]',
    });

    expect(contextMenuItem('rename')).toBeUndefined();
    expect(contextMenuItem('delete')).toBeDefined();
  });

  it('keeps renaming in the row context menu for one selected tag', async () => {
    await selectTag('Reimbursable');
    await userEvent.pointer({
      target: screen.getByText('#Reimbursable'),
      keys: '[MouseRight]',
    });

    expect(contextMenuItem('rename')).toBeDefined();
  });

  it('drops renaming from the selection menu for a multi-selection', async () => {
    await selectTag('Reimbursable');
    await selectTag('Work');

    const menu = await openSelectionMenu();

    expect(within(menu).queryByText('Rename')).not.toBeInTheDocument();
    expect(within(menu).getByText('Delete')).toBeInTheDocument();
  });

  it('renames the tag on submit', async () => {
    await startRenaming('Reimbursable');

    const input = screen.getByDisplayValue('Reimbursable');
    await userEvent.clear(input);
    await userEvent.type(input, 'ToBeReimbursed{Enter}');

    expect(renameTag).toHaveBeenCalledTimes(1);
    expect(renameTag).toHaveBeenCalledWith({
      id: 'tag-1',
      tag: 'ToBeReimbursed',
    });
    // No editor is left open anywhere: the navigator would otherwise carry
    // editing on to the next row's tag field
    expect(screen.queryAllByTestId('tag')).toHaveLength(0);
  });

  describe('creating a tag', () => {
    async function fillNewTagRow(name: string, description?: string) {
      await userEvent.click(screen.getByText('Add New'));
      await userEvent.type(screen.getByPlaceholderText('New tag'), name);

      if (description !== undefined) {
        // The description cell only becomes an input once it is focused
        await userEvent.tab();
        await userEvent.type(
          await screen.findByPlaceholderText('Tag description'),
          description,
        );
      }
    }

    it('keeps the description when submitting with Enter', async () => {
      await fillNewTagRow('pet-supplies', 'Food and vet visits');

      await userEvent.keyboard('{Enter}');
      await act(() => Promise.resolve());

      expect(createTag).toHaveBeenCalledTimes(1);
      expect(createTag).toHaveBeenCalledWith({
        tag: 'pet-supplies',
        color: null,
        description: 'Food and vet visits',
      });
    });

    it('keeps the description when submitting with the Add button', async () => {
      await fillNewTagRow('pet-supplies', 'Food and vet visits');

      await userEvent.click(screen.getByTestId('add-button'));
      await act(() => Promise.resolve());

      expect(createTag).toHaveBeenCalledTimes(1);
      expect(createTag).toHaveBeenCalledWith({
        tag: 'pet-supplies',
        color: null,
        description: 'Food and vet visits',
      });
    });

    it('creates the tag from Enter in the tag field', async () => {
      await fillNewTagRow('pet-supplies');

      await userEvent.keyboard('{Enter}');
      await act(() => Promise.resolve());

      expect(createTag).toHaveBeenCalledTimes(1);
      expect(createTag).toHaveBeenCalledWith({
        tag: 'pet-supplies',
        color: null,
        description: '',
      });
    });

    it('keeps a description committed by tabbing out of the cell', async () => {
      await fillNewTagRow('pet-supplies', 'Food and vet visits');

      await userEvent.tab();
      await userEvent.click(screen.getByTestId('add-button'));
      await act(() => Promise.resolve());

      expect(createTag).toHaveBeenCalledWith({
        tag: 'pet-supplies',
        color: null,
        description: 'Food and vet visits',
      });
    });

    it('does not create a tag whose name is already taken', async () => {
      await fillNewTagRow('Work', 'Duplicate of an existing tag');

      await userEvent.keyboard('{Enter}');
      await act(() => Promise.resolve());

      expect(createTag).not.toHaveBeenCalled();
    });
  });
});
