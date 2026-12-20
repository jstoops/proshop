import mongoose from 'mongoose';

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI);
    console.log(`MongoDB Connected: ${conn.connection.host}`);

    // Wait for the indexes the app relies on, such as one order per PayPal
    // transaction. If one can't be built (for example, the data already
    // breaks it), stop rather than run without it.
    await Promise.all(
      mongoose.modelNames().map((name) => mongoose.model(name).init())
    );
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
};

export default connectDB;
