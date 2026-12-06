import { fireEvent } from '@testing-library/react-native';

/**
 * A no-op edit to the template editor: a trailing space on the name, which
 * Save trims away. Since S25 r22 TRN-42 an untouched saved template keeps its
 * Save faint (nothing to save), so a test that checks what an UNEDITED draft
 * round-trips to makes this one change first; the saved template is the same.
 */
export async function touchTemplateName(q: { getByTestId: (id: string) => { props: { value?: string } } }): Promise<void> {
  const field = q.getByTestId('template-name');
  await fireEvent.changeText(field as never, `${field.props.value ?? ''} `);
}
