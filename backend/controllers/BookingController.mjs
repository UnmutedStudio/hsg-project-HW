import express from 'express';
import { BookingModel } from '../models/BookingModel.mjs';
import { BookingDetailsModel } from '../models/BookingDetailsModel.mjs';
import { SessionDetailModel } from '../models/SessionDetailModel.mjs';
import { AuthenticationController } from './AuthenticationController.mjs';
import { UserModel } from '../models/UserModel.mjs';
/**
 * This controller is for managing and displaying bookings for High St Gym application.
 * It will help render the different operations for different users.
 */
export class BookingController {
  /**
   * This express router contains all BookingController routes
   */
  static routes = express.Router();
  static {
    // Member bookings
    this.routes.get(
      '/',
      AuthenticationController.restrict(['member']),
      this.viewMyBookings,
    );
    // member review and create bookings
    this.routes.get(
      '/create/:sessionId',
      AuthenticationController.restrict(['member']),
      this.viewCreateBooking,
    );
    this.routes.post(
      '/create',
      AuthenticationController.restrict(['member']),
      this.handleOwnBookings,
    );
    // Admin booking management
    this.routes.get(
      '/admin',
      AuthenticationController.restrict(['admin']),
      this.viewBookingManagement,
    );
    this.routes.get(
      '/admin/:id',
      AuthenticationController.restrict(['admin']),
      this.viewBookingManagement,
    );
    this.routes.post(
      '/admin',
      AuthenticationController.restrict(['admin']),
      this.handleBookingManagement,
    );
    this.routes.post(
      '/admin/:id',
      AuthenticationController.restrict(['admin']),
      this.handleBookingManagement,
    );
    // member booking confirmation and delete
    this.routes.get(
      '/:id',
      AuthenticationController.restrict(['member']),
      this.viewConfirmedBooking,
    );
    this.routes.post(
      '/:id/delete',
      AuthenticationController.restrict(['member']),
      this.handleOwnBookings,
    );
  }
  /**
   * Render the booking table of own bookings for the authenticated member.
   *
   * @param {express.Request} req | this is the express request object that contains: authenticated member, status & date range query parameters.
   * @param {express.Response} res | this is the express response object that renders the member booking page or the status page.
   */
  static viewMyBookings(req, res) {
    BookingDetailsModel.getByMemberId(req.authenticatedUser.id)
      .then((bookingDetails) => {
        const selectedStatusFilter = req.query.status_filter?.trim() ?? '';
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (selectedStatusFilter) {
          bookingDetails = bookingDetails.filter((bookingDetail) => {
            const sessionDate = new Date(bookingDetail.session.dateSession);
            sessionDate.setHours(0, 0, 0, 0);
            if (selectedStatusFilter === 'completed') {
              return sessionDate < today;
            }
            if (selectedStatusFilter === 'upcoming') {
              return (
                sessionDate >= today &&
                bookingDetail.booking.bookingStatus === 'confirmed'
              );
            }
            if (selectedStatusFilter === 'cancelled') {
              return bookingDetail.booking.bookingStatus === 'cancelled';
            }
            return true;
          });
        }
        const dateFrom = req.query.date_from?.trim() ?? '';
        const dateTo = req.query.date_to?.trim() ?? '';
        if (dateFrom) {
          bookingDetails = bookingDetails.filter(
            (bookingDetail) =>
              bookingDetail.session.dateSession >=
              new Date(`${dateFrom}T00:00:00`),
          );
        }
        if (dateTo) {
          bookingDetails = bookingDetails.filter(
            (bookingDetail) =>
              bookingDetail.session.dateSession <=
              new Date(`${dateTo}T23:59:59`),
          );
        }
        res.render('bookings.ejs', {
          bookingDetails,
          selectedStatusFilter,
          dateFrom,
          dateTo,
          authenticatedUser: req.authenticatedUser,
        });
      })
      .catch((error) => {
        console.error(error);
        res.status(500).render('status.ejs', {
          status: 'Database error',
          message: 'Bookings could not be loaded.',
          authenticatedUser: req.authenticatedUser,
        });
      });
  }
  /**
   * This renders the selected session details for the member to cross check before booking
   * 
   * @param {express.Request} req | this is the express request object that contains: session Id that is selected and the authenticated member details.
   * @param {express.Response} res | this is the express response object that renders the review booking or status page.
   */
  static viewCreateBooking(req, res) {
    SessionDetailModel.getById(req.params.sessionId)
      .then((sessionDetail) => {
        res.render('booking_details.ejs', {
          sessionDetail,
          authenticatedUser: req.authenticatedUser,
        });
      })
      .catch((error) => {
        console.error(error);
        res.status(404).render('status.ejs', {
          status: 'Session not found',
          message: 'The session you selected could not be loaded.',
          authenticatedUser: req.authenticatedUser,
        });
      });
  }
  /**
   * Render the confirmed booking made by the authenticated member user
   *
   * @param {express.Request} req | this is the express request object that contains: the booking id that is selected and the authenticated member details
   * @param {express.Response} res | this is the express response object that  renders the confirmed booking or status page.
   */
  static viewConfirmedBooking(req, res) {
    BookingModel.getById(req.params.id)
      .then((booking) => {
        if (booking.userId != req.authenticatedUser.id) {
          res.status(403).render('status.ejs', {
            status: 'Access forbidden',
            message: "You cannot view another member's booking.",
            authenticatedUser: req.authenticatedUser,
          });
          return;
        }
        SessionDetailModel.getById(booking.sessionId)
          .then((sessionDetail) => {
            res.render('booking_confirmed.ejs', {
              booking,
              sessionDetail,
              authenticatedUser: req.authenticatedUser,
            });
          })
          .catch((error) => {
            console.error(error);
            res.status(404).render('status.ejs', {
              status: 'Session not found',
              message: 'Your booked session details could not be loaded.',
              authenticatedUser: req.authenticatedUser,
            });
          });
      })
      .catch((error) => {
        console.error(error);
        res.status(404).render('status.ejs', {
          status: 'Booking not found',
          message: 'Your booking could not be loaded.',
          authenticatedUser: req.authenticatedUser,
        });
      });
  }
  /**
   * This renders the admin mangement page for bookings and has readable session and booking details
   * it also has the form dropdown data available.
   * 
   * @param {express.Request} req | this is the express request object that contains: booking is that is selected and search, filter, date ranges and sort query parameters.
   * @param {express.Response} res | this is the express response object that renders the booking management page or the status page.
   */
  static viewBookingManagement(req, res) {
    const selectedBookingId = req.params.id;
    const searchTerm = req.query.search_term?.trim() ?? '';
    const bookingQuery = searchTerm
      ? BookingDetailsModel.getBySearch(searchTerm)
      : BookingDetailsModel.getAll();
    bookingQuery
      .then((bookingDetails) => {
        const memberFilters = [];
        for (const bookingDetail of bookingDetails) {
          const memberName = `${bookingDetail.member.firstName} ${bookingDetail.member.lastName}`;
          if (!memberFilters.includes(memberName)) {
            memberFilters.push(memberName);
          }
        }
        const selectedMemberFilter = req.query.member_filter?.trim() ?? '';
        if (selectedMemberFilter) {
          bookingDetails = bookingDetails.filter(
            (bookingDetail) =>
              `${bookingDetail.member.firstName} ${bookingDetail.member.lastName}` ===
              selectedMemberFilter,
          );
        }
        const activityFilters = [];
        for (const bookingDetail of bookingDetails) {
          if (!activityFilters.includes(bookingDetail.activity.activityName)) {
            activityFilters.push(bookingDetail.activity.activityName);
          }
        }
        const selectedActivityFilter = req.query.activity_filter?.trim() ?? '';
        if (selectedActivityFilter) {
          bookingDetails = bookingDetails.filter(
            (bookingDetail) =>
              bookingDetail.activity.activityName === selectedActivityFilter,
          );
        }
        const trainerFilters = [];
        for (const bookingDetail of bookingDetails) {
          const trainerName = `${bookingDetail.trainer.firstName} ${bookingDetail.trainer.lastName}`;

          if (!trainerFilters.includes(trainerName)) {
            trainerFilters.push(trainerName);
          }
        }
        const selectedTrainerFilter = req.query.trainer_filter?.trim() ?? '';
        if (selectedTrainerFilter) {
          bookingDetails = bookingDetails.filter(
            (bookingDetail) =>
              `${bookingDetail.trainer.firstName} ${bookingDetail.trainer.lastName}` ===
              selectedTrainerFilter,
          );
        }
        const locationFilters = [];
        for (const bookingDetail of bookingDetails) {
          if (!locationFilters.includes(bookingDetail.location.locationName)) {
            locationFilters.push(bookingDetail.location.locationName);
          }
        }
        const selectedLocationFilter = req.query.location_filter?.trim() ?? '';
        if (selectedLocationFilter) {
          bookingDetails = bookingDetails.filter(
            (bookingDetail) =>
              bookingDetail.location.locationName === selectedLocationFilter,
          );
        }
        const statusFilters = [];
        for (const bookingDetail of bookingDetails) {
          if (!statusFilters.includes(bookingDetail.booking.bookingStatus)) {
            statusFilters.push(bookingDetail.booking.bookingStatus);
          }
        }
        const selectedStatusFilter = req.query.status_filter?.trim() ?? '';
        if (selectedStatusFilter) {
          bookingDetails = bookingDetails.filter(
            (bookingDetail) =>
              bookingDetail.booking.bookingStatus === selectedStatusFilter,
          );
        }
        const weekStart = new Date();
        weekStart.setHours(0, 0, 0, 0);
        const weekEnd = new Date(weekStart);
        weekEnd.setDate(weekEnd.getDate() + 6);
        const formatDateInput = (date) => {
          const year = date.getFullYear();
          const month = String(date.getMonth() + 1).padStart(2, '0');
          const day = String(date.getDate()).padStart(2, '0');
          return `${year}-${month}-${day}`;
        };
        const dateFrom =
          req.query.date_from?.trim() || formatDateInput(weekStart);
        const dateTo = req.query.date_to?.trim() || formatDateInput(weekEnd);
        bookingDetails = bookingDetails.filter((bookingDetail) => {
          const sessionDate = bookingDetail.session.dateSession;
          return (
            sessionDate >= new Date(`${dateFrom}T00:00:00`) &&
            sessionDate <= new Date(`${dateTo}T23:59:59`)
          );
        });
        const sortOrder = req.query.sort ?? 'default';
        if (sortOrder === 'member_asc') {
          bookingDetails.sort((a, b) =>
            `${a.member.firstName} ${a.member.lastName}`.localeCompare(
              `${b.member.firstName} ${b.member.lastName}`,
            ),
          );
        }
        if (sortOrder === 'member_desc') {
          bookingDetails.sort((a, b) =>
            `${b.member.firstName} ${b.member.lastName}`.localeCompare(
              `${a.member.firstName} ${a.member.lastName}`,
            ),
          );
        }
        if (sortOrder === 'activity_asc') {
          bookingDetails.sort((a, b) =>
            a.activity.activityName.localeCompare(b.activity.activityName),
          );
        }
        if (sortOrder === 'activity_desc') {
          bookingDetails.sort((a, b) =>
            b.activity.activityName.localeCompare(a.activity.activityName),
          );
        }
        if (sortOrder === 'trainer_asc') {
          bookingDetails.sort((a, b) =>
            `${a.trainer.firstName} ${a.trainer.lastName}`.localeCompare(
              `${b.trainer.firstName} ${b.trainer.lastName}`,
            ),
          );
        }
        if (sortOrder === 'trainer_desc') {
          bookingDetails.sort((a, b) =>
            `${b.trainer.firstName} ${b.trainer.lastName}`.localeCompare(
              `${a.trainer.firstName} ${a.trainer.lastName}`,
            ),
          );
        }
        if (sortOrder === 'location_asc') {
          bookingDetails.sort((a, b) =>
            a.location.locationName.localeCompare(b.location.locationName),
          );
        }
        if (sortOrder === 'location_desc') {
          bookingDetails.sort((a, b) =>
            b.location.locationName.localeCompare(a.location.locationName),
          );
        }
        if (sortOrder === 'date_asc') {
          bookingDetails.sort(
            (a, b) => a.session.dateSession - b.session.dateSession,
          );
        }
        if (sortOrder === 'date_desc') {
          bookingDetails.sort(
            (a, b) => b.session.dateSession - a.session.dateSession,
          );
        }
        if (sortOrder === 'time_asc') {
          bookingDetails.sort((a, b) =>
            a.session.timeSession.localeCompare(b.session.timeSession),
          );
        }
        if (sortOrder === 'time_desc') {
          bookingDetails.sort((a, b) =>
            b.session.timeSession.localeCompare(a.session.timeSession),
          );
        }
        if (sortOrder === 'status_asc') {
          bookingDetails.sort((a, b) =>
            a.booking.bookingStatus.localeCompare(b.booking.bookingStatus),
          );
        }
        if (sortOrder === 'status_desc') {
          bookingDetails.sort((a, b) =>
            b.booking.bookingStatus.localeCompare(a.booking.bookingStatus),
          );
        }
        //search the list of all bookings
        const selectedBookingDetail = bookingDetails.find(
          (bookingDetail) => bookingDetail.booking.id == selectedBookingId,
        );
        const selectedBooking =
          selectedBookingDetail?.booking ??
          new BookingModel(null, '', '', 'confirmed', 0);
        SessionDetailModel.getAll()
          .then((sessionDetails) => {
            UserModel.getAll()
              .then((users) => {
                const members = users.filter((user) => user.role == 'member');
                res.render('management_bookings.ejs', {
                  bookingDetails,
                  selectedBooking,
                  members,
                  sessionDetails,
                  memberFilters,
                  selectedMemberFilter,
                  activityFilters,
                  selectedActivityFilter,
                  trainerFilters,
                  selectedTrainerFilter,
                  locationFilters,
                  selectedLocationFilter,
                  statusFilters,
                  selectedStatusFilter,
                  dateFrom,
                  dateTo,
                  authenticatedUser: req.authenticatedUser,
                  sortOrder,
                });
              })
              .catch((error) => {
                console.error(error);
                res.status(500).render('status.ejs', {
                  status: 'Database error',
                  message: 'The members could not be loaded.',
                  authenticatedUser: req.authenticatedUser,
                });
              });
          })
          .catch((error) => {
            console.error(error);
            res.status(500).render('status.ejs', {
              status: 'Database error',
              message: 'The session details could not be loaded.',
              authenticatedUser: req.authenticatedUser,
            });
          });
      })
      .catch((error) => {
        console.error(error);
        res.status(500).render('status.ejs', {
          status: 'Database error',
          message: 'The bookings could not be loaded',
          authenticatedUser: req.authenticatedUser,
        });
      });
  }
  /**
   * This handles the management of the bookings in the admin page for CREATE, Update and DELETE actions
   *
   * @param {express.Request} req | this is the express request object that contains: booking id that is selected, form data that is submitted and authenticated user details.
   * @param {express.Response} res | this is the express response object that supports redirection afte the creat update or delete action is successful or it shows the status page. 
   */
  static handleBookingManagement(req, res) {
    const selectedBookingId = req.params.id;
    const formData = req.body;
    const action = formData.action;

    // this is the the new booking structure
    const booking = new BookingModel(
      selectedBookingId,
      formData.userId,
      formData.sessionId,
      formData.bookingStatus,
      0,
    );
    if (action === 'create') {
      // this handles the validation of a booking and authenticated user and renders Booking through to the model
      // regex to ensure server-side validation is in place to avoid manula updates in the browser
      if (!/^[0-9]+$/.test(formData.userId)) {
        res.status(400).render('status.ejs', {
          status: 'Invalid input provided',
          message: 'Please select a valid member.',
          authenticatedUser: req.authenticatedUser,
        });
        return;
      }
      if (!/^[0-9]+$/.test(formData.sessionId)) {
        res.status(400).render('status.ejs', {
          status: 'Invalid input provided',
          message: 'Please select a valid session.',
          authenticatedUser: req.authenticatedUser,
        });
        return;
      }
      if (!['confirmed', 'cancelled'].includes(formData.bookingStatus)) {
        res.status(400).render('status.ejs', {
          status: 'Invalid input provided',
          message: 'Please select a booking status.',
          authenticatedUser: req.authenticatedUser,
        });
        return;
      }
      //this creates and returns the Booking on the admin Booking management page
      //only if the member hasn't already booked into a session.
      BookingModel.getByMemberSession(formData.userId, formData.sessionId)
        .then(() => {
          res.status(400).render('status.ejs', {
            status: 'Booking already exists',
            message: 'This member is already booked into this session.',
            authenticatedUser: req.authenticatedUser,
          });
        })
        .catch((error) => {
          if (error !== 'not found') {
            console.error(error);
            res.status(500).render('status.ejs', {
              status: 'Database error',
              message:
                'There was an issue checking whether this member already has this booking.',
              authenticatedUser: req.authenticatedUser,
            });
            return;
          }
          BookingModel.create(booking)
            .then(() => {
              res.redirect('/bookings/admin');
            })
            .catch((createError) => {
              console.error(createError);
              res.status(500).render('status.ejs', {
                status: 'Database error',
                message: 'The booking could not be created.',
                authenticatedUser: req.authenticatedUser,
              });
            });
        });
    } else if (action === 'update') {
      if (!selectedBookingId) {
        // checking the nooking id exists
        res.status(400).render('status.ejs', {
          status: 'Invalid booking ID',
          message: 'Please select a valid booking to update.',
          authenticatedUser: req.authenticatedUser,
        });
        return;
      }
      BookingModel.getByMemberSession(
        // searching the member booking already exists
        formData.userId,
        formData.sessionId,
      )
        .then((existingBooking) => {
          // rejects the duplicate
          if (existingBooking.id != selectedBookingId) {
            // checks if it can proceed to update
            res.status(400).render('status.ejs', {
              status: 'Booking already exists',
              message: 'This member is already booked into this session.',
              authenticatedUser: req.authenticatedUser,
            });
            return;
          }
          BookingModel.update(booking) // saves to the database
            .then((result) => {
              if (result.affectedRows > 0) {
                //confirms update
                res.redirect('/bookings/admin'); //redirects back to CRUD screen
              } else {
                res.status(404).render('status.ejs', {
                  status: 'Booking update error',
                  message: 'The booking could not be found.',
                  authenticatedUser: req.authenticatedUser,
                });
              }
            })
            .catch((error) => {
              console.error(error);
              res.status(500).render('status.ejs', {
                status: 'Database error',
                message: 'The booking could not be updated.',
                authenticatedUser: req.authenticatedUser,
              });
            });
        })
        .catch((error) => {
          if (error === 'not found') {
            BookingModel.update(booking)
              .then((result) => {
                if (result.affectedRows > 0) {
                  res.redirect('/bookings/admin');
                } else {
                  res.status(404).render('status.ejs', {
                    status: 'Booking update error',
                    message: 'The booking could not be found.',
                    authenticatedUser: req.authenticatedUser,
                  });
                }
              })
              .catch((updateError) => {
                console.error(updateError);
                res.status(500).render('status.ejs', {
                  status: 'Database error',
                  message: 'The booking could not be updated.',
                  authenticatedUser: req.authenticatedUser,
                });
              });
          } else {
            console.error(error);
            res.status(500).render('status.ejs', {
              status: 'Database error',
              message: 'The booking could not be checked for duplicates.',
              authenticatedUser: req.authenticatedUser,
            });
          }
        });
    } else if (action === 'delete') {
      BookingModel.delete(selectedBookingId)
        .then((result) => {
          if (result.affectedRows > 0) {
            res.redirect('/bookings/admin');
          } else {
            res.status(404).render('status.ejs', {
              status: 'booking was not found',
              message: 'The booking could not be found.',
              authenticatedUser: req.authenticatedUser,
            });
          }
        })
        .catch((error) => {
          console.error(error);
          res.status(500).render('status.ejs', {
            status: 'Database error',
            message: 'The Booking could not be deleted.',
            authenticatedUser: req.authenticatedUser,
          });
        });
    } else {
      res.status(400).render('status.ejs', {
        status: 'The action is invalid',
        message: 'This action does not work on the form',
        authenticatedUser: req.authenticatedUser,
      });
    }
  }
  /**
   * This handles the management of the Bookings from the authenicated member
   * the page allows for CREATE and DELETE actions
   *
   * @param {express.Request} req | this is the express request object that contains: booking id that is selected, form data that is submitted and authenticated member details.
   * @param {express.Response} res | this is the express response object that supports redirection afte the create or delete action is successful or it shows the status page. 
   */
  static handleOwnBookings(req, res) {
    const selectedBookingId = req.params.id;
    const formData = req.body;
    const action = formData.action;

    const booking = new BookingModel(
      selectedBookingId,
      req.authenticatedUser.id, // this will force the member to attach to the booking
      formData.sessionId,
      'confirmed',
      0,
    );
    if (action === 'create') {
      if (!/^[0-9]+$/.test(formData.sessionId)) {
        res.status(400).render('status.ejs', {
          status: 'Invalid input provided.',
          message: 'Please select a valid session',
          authenticatedUser: req.authenticatedUser,
        });
        return;
      }
      BookingModel.getByMemberSession(
        req.authenticatedUser.id,
        formData.sessionId,
      )
        .then(() => {
          res.status(400).render('status.ejs', {
            status: 'Booking already exists',
            message: 'You have already booked this session.',
            authenticatedUser: req.authenticatedUser,
          });
        })
        .catch(() => {
          BookingModel.create(booking)
            .then((result) => {
              if (result.affectedRows > 0) {
                res.redirect('/bookings/' + result.insertId);
              } else {
                res.status(500).render('status.ejs', {
                  status: 'Database error',
                  message: 'Your Booking could not be created.',
                  authenticatedUser: req.authenticatedUser,
                });
              }
            })
            .catch((error) => {
              console.error(error);
              res.status(500).render('status.ejs', {
                status: 'Database error',
                message: 'Your Booking could not be created.',
                authenticatedUser: req.authenticatedUser,
              });
            });
        });
      return;
    } else if (action === 'delete') {
      BookingModel.deleteByMember(selectedBookingId, req.authenticatedUser.id)
        .then((result) => {
          if (result.affectedRows > 0) {
            res.redirect('/bookings');
          } else {
            res.status(404).render('status.ejs', {
              status: 'Booking was not found',
              message: 'The Booking could not be found.',
              authenticatedUser: req.authenticatedUser,
            });
          }
        })
        .catch((error) => {
          console.error(error);
          res.status(500).render('status.ejs', {
            status: 'Database error',
            message: 'Your Booking could not be deleted.',
            authenticatedUser: req.authenticatedUser,
          });
        });
    } else {
      res.status(400).render('status.ejs', {
        status: 'The action is invalid',
        message: 'This action does not work on the form',
        authenticatedUser: req.authenticatedUser,
      });
    }
  }
}
