const messageSchema = new mongoose.Schema({
  senderId:   { type: String, required: true },
  receiverId: { type: String, required: true },
  text:       { type: String, required: true },
  read:       { type: Boolean, default: false },
}, { timestamps: true });
 
// Index for fast conversation lookup
messageSchema.index({ senderId: 1, receiverId: 1 });
messageSchema.index({ receiverId: 1, read: 1 });
 
const Message = mongoose.models.Message || mongoose.model('Message', messageSchema);