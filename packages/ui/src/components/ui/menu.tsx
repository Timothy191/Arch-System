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

import { Lock } from 'lucide-react';
import * as React from 'react';
import { cn } from '../../lib/utils';
import { Logo } from '../Logo';
import { Button } from './button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './dropdown-menu';

export function MenuContainer({ children }: { children: React.ReactNode }) {
  return <DropdownMenu>{children}</DropdownMenu>;
}

export interface MenuButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  showChevron?: boolean;
  variant?: 'default' | 'secondary' | 'outline' | 'ghost' | 'link' | 'unstyled';
  size?: 'default' | 'small' | 'large' | 'icon';
  isSvgOnly?: boolean;
  shape?: 'square' | 'circle';
}

export const MenuButton = React.forwardRef<HTMLButtonElement, MenuButtonProps>(
  (
    { children, showChevron, variant = 'default', size, isSvgOnly, shape, className, ...props },
    ref
  ) => {
    if (variant === 'unstyled') {
      return (
        <DropdownMenuTrigger asChild>
          <button ref={ref} className={cn('outline-none', className)} {...props}>
            {children}
          </button>
        </DropdownMenuTrigger>
      );
    }

    return (
      <DropdownMenuTrigger asChild>
        <Button
          ref={ref}
          variant={variant}
          size={size}
          className={cn(className, isSvgOnly && 'px-2')}
          {...props}
        >
          {children}
          {showChevron && (
            <Logo
              variant="gold"
              className="ml-2 h-3.5 w-3.5 rotate-180 transition-transform duration-200 ease-out [[data-state=open]_&]:rotate-0"
            />
          )}
        </Button>
      </DropdownMenuTrigger>
    );
  }
);
MenuButton.displayName = 'MenuButton';

export interface MenuProps {
  children: React.ReactNode;
  width?: number | string;
  align?: 'start' | 'center' | 'end';
  position?: string; // e.g. left-start, converted to side/align
}

export function Menu({ children, width, align = 'start', position }: MenuProps) {
  let side: 'top' | 'right' | 'bottom' | 'left' = 'bottom';
  let resolvedAlign = align;

  if (position) {
    const [pSide, pAlign] = position.split('-');
    if (pSide === 'top' || pSide === 'bottom' || pSide === 'left' || pSide === 'right') {
      side = pSide;
    }
    if (pAlign === 'start' || pAlign === 'center' || pAlign === 'end') {
      resolvedAlign = pAlign;
    }
  }

  return (
    <DropdownMenuContent
      align={resolvedAlign}
      side={side}
      style={{ width: width ? (typeof width === 'number' ? `${width}px` : width) : undefined }}
    >
      {children}
    </DropdownMenuContent>
  );
}

export interface MenuItemProps
  extends Omit<React.ComponentPropsWithoutRef<typeof DropdownMenuItem>, 'prefix'> {
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  href?: string;
  type?: 'default' | 'error';
}

export const MenuItem = React.forwardRef<React.ElementRef<typeof DropdownMenuItem>, MenuItemProps>(
  ({ className, children, prefix, suffix, type, href, onClick, ...props }, ref) => {
    const Component = href ? 'a' : 'div';

    return (
      <DropdownMenuItem
        ref={ref}
        asChild={!!href}
        onClick={onClick}
        className={cn(
          'flex w-full cursor-pointer items-center',
          type === 'error' && 'text-red-600 focus:bg-red-100 focus:text-red-700',
          className
        )}
        {...props}
      >
        <Component href={href} className="flex w-full items-center">
          {prefix && <span className="mr-2 flex items-center justify-center">{prefix}</span>}
          <span className="flex-1 truncate">{children}</span>
          {suffix && <span className="ml-2 flex items-center justify-center">{suffix}</span>}
        </Component>
      </DropdownMenuItem>
    );
  }
);
MenuItem.displayName = 'MenuItem';

export const MenuLink = React.forwardRef<React.ElementRef<typeof DropdownMenuItem>, MenuItemProps>(
  (props, ref) => <MenuItem ref={ref} {...props} />
);
MenuLink.displayName = 'MenuLink';

export const MenuItemLocked = React.forwardRef<
  React.ElementRef<typeof DropdownMenuItem>,
  MenuItemProps
>(({ children, ...props }, ref) => (
  <MenuItem ref={ref} disabled suffix={<Lock className="h-4 w-4 opacity-50" />} {...props}>
    {children}
  </MenuItem>
));
MenuItemLocked.displayName = 'MenuItemLocked';

export const MenuDivider = DropdownMenuSeparator;

export function MenuSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{title}</DropdownMenuLabel>
      {children}
    </DropdownMenuGroup>
  );
}
