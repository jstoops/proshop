const notFound = (req, res, next) => {
  const error = new Error(`Not Found - ${req.originalUrl}`);
  res.status(404);
  next(error);
};

const GENERIC_MESSAGE = 'Something went wrong on our side. Please try again';

const errorHandler = (err, req, res, next) => {
  const production = process.env.NODE_ENV === 'production';
  // No handler chose a status: the error wasn't planned for
  const unplanned = res.statusCode === 200;
  let statusCode = unplanned ? 500 : res.statusCode;
  let message = err.message;

  // Express's own middleware gives its errors a status, such as 400 for a
  // body that isn't valid JSON or 413 for one that is too large
  if (
    unplanned &&
    Number.isInteger(err.status) &&
    err.status >= 400 &&
    err.status < 500
  ) {
    statusCode = err.status;
  }

  // Data the models rejected (a missing field, a value out of range) is a
  // problem with the request, not the server
  if (statusCode === 500 && err.name === 'ValidationError') {
    statusCode = 400;
    // Each field's own message, without the "X validation failed:" prefix
    const fieldMessages = Object.values(err.errors ?? {}).map((e) => e.message);
    if (fieldMessages.length > 0) {
      message = fieldMessages.join('. ');
    }
  }

  // A unique index refused the data (MongoDB's E11000 duplicate key error),
  // e.g. changing an email to one another account uses. Answer 400 without
  // the raw database message, which names the index and the value
  if (statusCode === 500 && err.code === 11000) {
    statusCode = 400;
    message = err.keyPattern?.email
      ? 'Email already in use'
      : 'A record with that value already exists';
  }

  // NOTE: checking for invalid ObjectId moved to it's own middleware
  // See README for further info.

  // An unplanned server error's message can name files, queries or stored
  // data. In production it goes to the server's log, not to the browser
  if (production && unplanned && statusCode >= 500) {
    console.error(err);
    message = GENERIC_MESSAGE;
  }

  res.status(statusCode).json({
    message: message,
    stack: production ? null : err.stack,
  });
};

export { notFound, errorHandler };
