import mongoose from "mongoose";
import Notification from "../notifications/notification.model.js";

const serializeNotification = (doc) => ({
  id: String(doc._id),
  _id: String(doc._id),
  type: doc.type || "general",
  title: doc.title || "",
  body: doc.body || "",
  route: doc.route || "",
  meta: doc.meta || {},
  isRead: Boolean(doc.isRead),
  readAt: doc.readAt || null,
  createdAt: doc.createdAt || null,
});

/** GET /api/mobile/notifications?filter=all|unread|read&limit=50 */
export const listMobileNotifications = async (req, res, next) => {
  try {
    const userId = req.user?._id;
    const filterParam = String(req.query.filter || "all").trim().toLowerCase();
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);

    const query = { userId };
    if (filterParam === "unread") query.isRead = false;
    else if (filterParam === "read") query.isRead = true;

    const [items, unreadCount] = await Promise.all([
      Notification.find(query)
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      Notification.countDocuments({ userId, isRead: false }),
    ]);

    return res.json({
      success: true,
      data: {
        items: items.map(serializeNotification),
        unreadCount,
      },
    });
  } catch (error) {
    next(error);
  }
};

/** PUT /api/mobile/notifications/:id/read */
export const markMobileNotificationRead = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid notification id",
      });
    }

    const updated = await Notification.findOneAndUpdate(
      { _id: id, userId: req.user._id },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true },
    ).lean();

    if (!updated) {
      return res.status(404).json({
        success: false,
        message: "Notification not found",
      });
    }

    return res.json({
      success: true,
      data: serializeNotification(updated),
    });
  } catch (error) {
    next(error);
  }
};

/** PUT /api/mobile/notifications/read-all */
export const markAllMobileNotificationsRead = async (req, res, next) => {
  try {
    await Notification.updateMany(
      { userId: req.user._id, isRead: false },
      { $set: { isRead: true, readAt: new Date() } },
    );

    return res.json({
      success: true,
      message: "All notifications marked as read",
    });
  } catch (error) {
    next(error);
  }
};
