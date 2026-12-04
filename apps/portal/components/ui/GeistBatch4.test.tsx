// Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
// This software is the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is
// the original creator and sole owner of this design and system.
//
// All patent rights associated with this work belong exclusively to Timothy Angelo
// O'Neil, independent of any corporate entity affiliation.
//
// THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY
// ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC
// DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.

import { Drawer } from '@repo/ui/components/ui/drawer';
import { Entity } from '@repo/ui/components/ui/entity';
import { Fieldset } from '@repo/ui/components/ui/fieldset';
import { File, Folder, Tree } from '@repo/ui/components/ui/file-tree';
import { Gauge } from '@repo/ui/components/ui/gauge';
import { Grid, GridCell, GridCross } from '@repo/ui/components/ui/grid';
import { Input, SearchInput } from '@repo/ui/components/ui/input';
import { JsonView } from '@repo/ui/components/ui/json-view';
import { Label } from '@repo/ui/components/ui/label';
import { LoadMoreButton } from '@repo/ui/components/ui/load-more-button';
import { LoadingDots } from '@repo/ui/components/ui/loading-dots';
import {
  Menu,
  MenuButton,
  MenuContainer,
  MenuItem,
  MenuItemLocked,
  MenuSection,
} from '@repo/ui/components/ui/menu';
import { render, screen } from '@testing-library/react';

describe('Geist Batch 4 Components', () => {
  it('renders Drawer correctly', () => {
    render(
      <Drawer show={true} onDismiss={() => {}}>
        Drawer Content
      </Drawer>
    );
    expect(screen.getByText('Drawer Content')).toBeInTheDocument();
  });

  it('renders Entity correctly', () => {
    render(<Entity title="My Project" description="Production environment" />);
    expect(screen.getByText('My Project')).toBeInTheDocument();
    expect(screen.getByText('Production environment')).toBeInTheDocument();
  });

  it('renders Fieldset correctly', () => {
    render(<Fieldset title="API Keys">Key List</Fieldset>);
    expect(screen.getByText('API Keys')).toBeInTheDocument();
    expect(screen.getByText('Key List')).toBeInTheDocument();
  });

  it('renders File Tree correctly', () => {
    render(
      <Tree>
        <Folder name="src">
          <File name="index.ts" />
        </Folder>
      </Tree>
    );
    expect(screen.getByText('src')).toBeInTheDocument();
  });

  it('renders Gauge correctly', () => {
    const { container } = render(<Gauge value={50} max={100} />);
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('renders Grid components correctly', () => {
    render(
      <Grid columns={3}>
        <GridCell columnSpan={2}>Main</GridCell>
        <GridCross />
      </Grid>
    );
    expect(screen.getByText('Main')).toBeInTheDocument();
  });

  it('renders Input and SearchInput correctly without duplicating padding onto wrapper div', () => {
    render(<Input placeholder="Text input" className="pl-10" />);
    render(<SearchInput placeholder="Search input" />);
    const textInput = screen.getByPlaceholderText('Text input');
    expect(textInput).toBeInTheDocument();
    expect(textInput.className).toContain('pl-10');
    expect(textInput.parentElement?.className).not.toContain('pl-10');
    expect(screen.getByPlaceholderText('Search input')).toBeInTheDocument();
  });

  it('renders JSON View correctly', () => {
    const data = { hello: 'world' };
    render(<JsonView value={data} />);
    expect(screen.getByText('"world"')).toBeInTheDocument();
  });

  it('renders Label correctly', () => {
    render(<Label required>Required Label</Label>);
    expect(screen.getByText('Required Label')).toBeInTheDocument();
  });

  it('renders Load More Button correctly', () => {
    render(<LoadMoreButton loading>Fetching</LoadMoreButton>);
    expect(screen.getByText('Loading...')).toBeInTheDocument();
  });

  it('renders Loading Dots correctly', () => {
    const { container } = render(<LoadingDots />);
    expect(container.firstChild).toBeInTheDocument();
  });

  it('renders Menu structure correctly', () => {
    render(
      <MenuContainer>
        <MenuButton>Actions</MenuButton>
        <Menu>
          <MenuSection title="Manage">
            <MenuItem>Edit</MenuItem>
            <MenuItemLocked>Delete</MenuItemLocked>
          </MenuSection>
        </Menu>
      </MenuContainer>
    );
    expect(screen.getByText('Actions')).toBeInTheDocument();
  });
});
