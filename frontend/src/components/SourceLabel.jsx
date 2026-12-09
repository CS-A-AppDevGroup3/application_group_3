import { Link } from 'react-router-dom';
import { locationText } from '../utils/format';

/**
 * Shows where an item came from: "Source: <section heading> · page 3".
 * With fileId it links to that section in the text editor, so the student can check it in the file's own words.
 * source: { sectionId, heading, pageNumber }
 */
export default function SourceLabel({ source, fileType, fileId }) {
  const where = locationText(source.pageNumber, fileType);
  const content = (
    <>
      Source: <b>{source.heading || 'Untitled section'}</b>
      {where && <> · {where}</>}
    </>
  );
  if (fileId && source.sectionId) {
    return (
      <Link className="source" to={`/files/${fileId}?section=${source.sectionId}`} title="Show this section's text">
        {content}
      </Link>
    );
  }
  return <span className="source">{content}</span>;
}
