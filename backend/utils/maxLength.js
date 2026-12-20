/**
 * A model's maximum length for a text field, with a message that says which
 * field and how long it may be (Mongoose's own repeats the whole value).
 *
 * @param {string} label The field as people know it, e.g. 'Name'
 * @param {number} max
 */
export default function maxLength(label, max) {
  return [max, `${label} must be at most ${max} characters`];
}
