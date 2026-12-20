const notFound = (req, res, next) => {
  const error = new Error(`Not Found - ${req.originalUrl}`);
  res.status(404);
  next(error);
};

const errorHandler = (err, req, res, next) => {
  let statusCode = res.statusCode === 200 ? 500 : res.statusCode;
  let message = err.message;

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

  res.status(statusCode).json({
    message: message,
    stack: process.env.NODE_ENV === 'production' ? null : err.stack,
  });
};

export { notFound, errorHandler };
