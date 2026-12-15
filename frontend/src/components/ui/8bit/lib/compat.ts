import {
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';

export function asChildProps<Render = ReactElement>(
  asChild: boolean | undefined,
  children: ReactNode,
  render?: Render
): { children: ReactNode; render?: Render | ReactElement } {
  if (render !== undefined) {
    return { children, render };
  }
  if (!(asChild && isValidElement<{ children?: ReactNode }>(children))) {
    return { children };
  }
  return {
    render: cloneElement(children, { children: undefined }),
    children: children.props.children,
  };
}
